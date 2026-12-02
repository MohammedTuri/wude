import express from 'express';
import cors from 'cors';
import pkg from 'pg';
const { Pool } = pkg;
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import multer from 'multer';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { v2 as cloudinary } from 'cloudinary';
import { CloudinaryStorage } from 'multer-storage-cloudinary';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '.env') });

const isProd = process.env.NODE_ENV === 'production';
const JWT_SECRET = process.env.JWT_SECRET || (!isProd ? 'wude-local-dev-secret-change-in-prod' : '');
if (!JWT_SECRET) {
    console.error('FATAL: JWT_SECRET environment variable must be set in production.');
    process.exit(1);
}
if (!process.env.JWT_SECRET) {
    console.warn('Warning: JWT_SECRET is not set; using local development fallback.');
}

const app = express();
const port = process.env.PORT || 5001;

app.use(cors());
app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Configure upload storage (Cloudinary if configured, fallback to local uploads)
const hasCloudinary = Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
    process.env.CLOUDINARY_API_KEY &&
    process.env.CLOUDINARY_API_SECRET
);

if (isProd && !hasCloudinary) {
    console.warn('Warning: Cloudinary credentials are not set. Uploaded photos on ephemeral cloud disks will not persist across restarts.');
}

let uploadStorage;
if (hasCloudinary) {
    cloudinary.config({
        cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
        api_key: process.env.CLOUDINARY_API_KEY,
        api_secret: process.env.CLOUDINARY_API_SECRET,
        secure: true
    });

    uploadStorage = new CloudinaryStorage({
        cloudinary,
        params: {
            folder: 'wude_profiles',
            allowed_formats: ['jpg', 'png', 'jpeg', 'webp'],
            transformation: [{ width: 800, height: 800, crop: 'limit' }]
        }
    });
} else {
    const uploadsDir = path.join(__dirname, 'public', 'uploads');
    try {
        if (!fs.existsSync(uploadsDir)) {
            fs.mkdirSync(uploadsDir, { recursive: true });
        }
        uploadStorage = multer.diskStorage({
            destination: (req, file, cb) => cb(null, uploadsDir),
            filename: (req, file, cb) => {
                const ext = path.extname(file.originalname) || '.jpg';
                cb(null, `profile-${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`);
            }
        });
    } catch (e) {
        uploadStorage = multer.memoryStorage();
    }
}

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/jpg']);
const upload = multer({
    storage: uploadStorage,
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        if (!ALLOWED_IMAGE_MIMES.has(file.mimetype)) {
            return cb(new Error('Only JPG, PNG, or WEBP images are allowed.'));
        }
        cb(null, true);
    }
});

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: (process.env.DATABASE_URL && (process.env.DATABASE_URL.includes('localhost') || process.env.DATABASE_URL.includes('127.0.0.1')))
        ? false
        : { rejectUnauthorized: false }
});

// Auto-init DB
const initDb = async () => {
    try {
        const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
        await pool.query(schema);
        console.log('Database Ready');
    } catch (err) {
        console.error('Database Init Failed:', err.message);
    }
};
initDb();

const PUBLIC_PROFILE_COLUMNS = [
    'id', 'full_name', 'age', 'gender', 'looking_for', 'bio', 'location',
    'photo_url', 'is_premium', 'marriage_timeline', 'profession', 'education',
    'income', 'marital_status', 'religion_practice', 'height', 'children_plans',
    'ethnicity', 'country_of_origin', 'photo_private', 'created_at'
].join(', ');

const SELF_USER_COLUMNS = `email, is_admin, premium_until, premium_plan, ${PUBLIC_PROFILE_COLUMNS}`;

const DAILY_FREE_LIKE_LIMIT = 5;
const ELITE_PLANS = {
    elite_monthly: {
        id: 'elite_monthly',
        name: '1 Month Elite',
        priceLabel: '$14.99 / mo',
        days: 30,
        googlePlayProductId: 'wude_elite_monthly',
        description: 'Unlimited interests, see who likes you & priority feed placement.'
    },
    elite_quarterly: {
        id: 'elite_quarterly',
        name: '3 Months Marriage Pass',
        priceLabel: '$34.99 / 3 mos',
        days: 90,
        badge: 'Most Popular',
        googlePlayProductId: 'wude_elite_quarterly',
        description: 'Save 22% while connecting intentionally with verified singles.'
    },
    elite_annual: {
        id: 'elite_annual',
        name: '12 Months Serious Intent',
        priceLabel: '$89.99 / yr',
        days: 365,
        badge: 'Best Value',
        googlePlayProductId: 'wude_elite_annual',
        description: 'Full year of Wude Elite access and priority visibility.'
    }
};

function hasActivePremium(userRow) {
    if (!userRow || !userRow.is_premium) return false;
    if (!userRow.premium_until) return true;
    return new Date(userRow.premium_until) > new Date();
}

async function getDailyLikesUsed(userId) {
    const res = await pool.query(
        "SELECT COUNT(*)::int AS cnt FROM wude_likes WHERE sender_id = $1 AND created_at >= NOW() - INTERVAL '24 hours'",
        [userId]
    );
    return res.rows[0]?.cnt || 0;
}

function signToken(user) {
    return jwt.sign(
        { id: user.id, email: user.email, is_admin: Boolean(user.is_admin) },
        JWT_SECRET,
        { expiresIn: '7d' }
    );
}

function sanitizeSelfUser(row) {
    if (!row) return null;
    const { password_hash, ...safe } = row;
    return safe;
}

function validateAdultAge(rawAge) {
    const parsed = Number(rawAge);
    if (!Number.isInteger(parsed) || parsed < 18 || parsed > 120) {
        return { valid: false, error: 'Members must be at least 18 years old.' };
    }
    return { valid: true, age: parsed };
}

async function verifyPasswordAndUpgrade(user, plainPassword) {
    const stored = user.password_hash || '';
    if (stored.startsWith('$2a$') || stored.startsWith('$2b$') || stored.startsWith('$2y$')) {
        return bcrypt.compare(plainPassword, stored);
    }
    // Seamless upgrade for legacy plaintext rows
    if (stored === plainPassword) {
        const hashed = await bcrypt.hash(plainPassword, 12);
        await pool.query('UPDATE wude_users SET password_hash = $1 WHERE id = $2', [hashed, user.id]);
        return true;
    }
    return false;
}

async function isBlockedBetween(userA, userB) {
    const res = await pool.query(
        'SELECT 1 FROM wude_blocks WHERE (blocker_id = $1 AND blocked_id = $2) OR (blocker_id = $2 AND blocked_id = $1) LIMIT 1',
        [userA, userB]
    );
    return res.rowCount > 0;
}

async function deleteUserAndRelatedData(userId) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query(
            'DELETE FROM wude_messages WHERE sender_id = $1 OR match_id IN (SELECT id FROM wude_matches WHERE user_one = $1 OR user_two = $1)',
            [userId]
        );
        await client.query('DELETE FROM wude_matches WHERE user_one = $1 OR user_two = $1', [userId]);
        await client.query('DELETE FROM wude_likes WHERE sender_id = $1 OR receiver_id = $1', [userId]);
        await client.query('DELETE FROM wude_interests WHERE sender_id = $1 OR receiver_id = $1', [userId]);
        await client.query('DELETE FROM wude_blocks WHERE blocker_id = $1 OR blocked_id = $1', [userId]);
        await client.query('DELETE FROM wude_reports WHERE reporter_id = $1 OR reported_id = $1', [userId]);
        await client.query('DELETE FROM wude_concierge_requests WHERE user_id = $1', [userId]);
        await client.query('DELETE FROM wude_subscriptions WHERE user_id = $1', [userId]);
        const del = await client.query('DELETE FROM wude_users WHERE id = $1 RETURNING id', [userId]);
        await client.query('COMMIT');
        return del.rowCount > 0;
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }
}

function requireAuth(req, res, next) {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    if (!token) {
        return res.status(401).json({ error: 'Authentication required' });
    }
    try {
        req.user = jwt.verify(token, JWT_SECRET);
        next();
    } catch (err) {
        return res.status(401).json({ error: 'Invalid or expired session token' });
    }
}

function requireSelf(paramName = 'id') {
    return (req, res, next) => {
        const targetId = Number(req.params[paramName]);
        if (!Number.isInteger(targetId) || targetId !== Number(req.user.id)) {
            return res.status(403).json({ error: 'Forbidden: you can only access your own account' });
        }
        next();
    };
}

function safeTimingEqual(a, b) {
    const bufA = Buffer.from(a || '', 'utf8');
    const bufB = Buffer.from(b || '', 'utf8');
    if (bufA.length !== bufB.length || bufA.length === 0) return false;
    return crypto.timingSafeEqual(bufA, bufB);
}

async function requireAdmin(req, res, next) {
    const configuredKey = process.env.ADMIN_API_KEY;
    const providedKey = req.headers['x-admin-key'];
    if (configuredKey && typeof providedKey === 'string' && safeTimingEqual(providedKey, configuredKey)) {
        return next();
    }

    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    if (token) {
        try {
            const payload = jwt.verify(token, JWT_SECRET);
            const result = await pool.query('SELECT is_admin FROM wude_users WHERE id = $1', [payload.id]);
            if (result.rows[0]?.is_admin) {
                req.user = payload;
                return next();
            }
        } catch (e) {
            // Fall through to 403
        }
    }

    return res.status(403).json({ error: 'Admin moderation access required' });
}

app.get('/api/health', (req, res) => res.json({ status: 'OK' }));

// --- Profiles Feed & Discovery Hub ---
app.get('/api/profiles', requireAuth, async (req, res) => {
    try {
        const { gender, country, minAge, maxAge, maritalStatus, religion, education } = req.query;
        const targetGender = gender === 'man' ? 'woman' : 'man';
        const viewerId = Number(req.user.id);

        let query = `
            SELECT ${PUBLIC_PROFILE_COLUMNS}
            FROM wude_users u
            WHERE u.gender = $1
              AND u.id != $2
              AND u.age >= 18
              AND NOT EXISTS (
                  SELECT 1 FROM wude_blocks b
                  WHERE (b.blocker_id = $2 AND b.blocked_id = u.id)
                     OR (b.blocker_id = u.id AND b.blocked_id = $2)
              )
        `;
        const params = [targetGender, viewerId];

        if (country && country !== 'All') {
            params.push(`%${country.trim()}%`);
            query += ` AND (u.location ILIKE $${params.length} OR u.country_of_origin ILIKE $${params.length})`;
        }

        if (minAge && !isNaN(parseInt(minAge, 10))) {
            params.push(Math.max(18, parseInt(minAge, 10)));
            query += ` AND u.age >= $${params.length}`;
        }

        if (maxAge && !isNaN(parseInt(maxAge, 10))) {
            params.push(parseInt(maxAge, 10));
            query += ` AND u.age <= $${params.length}`;
        }

        if (maritalStatus && maritalStatus !== 'All') {
            params.push(maritalStatus);
            query += ` AND u.marital_status = $${params.length}`;
        }

        if (religion && religion !== 'All') {
            params.push(`%${religion}%`);
            query += ` AND u.religion_practice ILIKE $${params.length}`;
        }

        if (education && education !== 'All') {
            params.push(`%${education}%`);
            query += ` AND u.education ILIKE $${params.length}`;
        }

        query += ' ORDER BY u.is_premium DESC, u.created_at DESC';
        const result = await pool.query(query, params);
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/profiles/:id', requireAuth, async (req, res) => {
    try {
        const targetId = Number(req.params.id);
        const viewerId = Number(req.user.id);
        if (!Number.isInteger(targetId)) {
            return res.status(400).json({ error: 'Invalid profile ID' });
        }

        if (targetId !== viewerId && await isBlockedBetween(viewerId, targetId)) {
            return res.status(404).json({ error: 'Profile not found' });
        }

        const cols = targetId === viewerId ? SELF_USER_COLUMNS : PUBLIC_PROFILE_COLUMNS;
        const result = await pool.query(`SELECT ${cols} FROM wude_users WHERE id = $1`, [targetId]);
        if (result.rows.length === 0) return res.status(404).json({ error: 'Profile not found' });
        res.json(result.rows[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// --- Authentication & Registration ---
app.post('/api/register', async (req, res) => {
    try {
        const {
            email, password, full_name, age, gender, location, height,
            profession, education, marital_status, religion_practice,
            marriage_timeline, children_plans, income, bio, ethnicity,
            country_of_origin, looking_for
        } = req.body;

        if (!email || !password || !full_name) {
            return res.status(400).json({ error: 'Email, password, and full name are required.' });
        }

        if (String(password).length < 6) {
            return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
        }

        const ageCheck = validateAdultAge(age);
        if (!ageCheck.valid) {
            return res.status(400).json({ error: ageCheck.error });
        }

        const normalizedGender = gender === 'man' ? 'man' : 'woman';
        const defaultLookingFor = looking_for || (normalizedGender === 'man' ? 'woman' : 'man');
        const defaultPhoto = 'https://images.unsplash.com/photo-1523824921871-d6f1a31951bc';
        const passwordHash = await bcrypt.hash(password, 12);

        const result = await pool.query(
            `INSERT INTO wude_users (
                email, password_hash, full_name, age, gender, looking_for, location,
                height, profession, education, marital_status, religion_practice,
                marriage_timeline, children_plans, income, bio, ethnicity,
                country_of_origin, photo_url
            ) VALUES (
                $1, $2, $3, $4, $5, $6, $7,
                $8, $9, $10, $11, $12,
                $13, $14, $15, $16, $17,
                $18, $19
            ) RETURNING *`,
            [
                email.trim().toLowerCase(),
                passwordHash,
                full_name.trim(),
                ageCheck.age,
                normalizedGender,
                defaultLookingFor,
                location || null,
                height || null,
                profession || null,
                education || null,
                marital_status || null,
                religion_practice || null,
                marriage_timeline || null,
                children_plans || null,
                income || null,
                bio || null,
                ethnicity || null,
                country_of_origin || null,
                defaultPhoto
            ]
        );
        const user = sanitizeSelfUser(result.rows[0]);
        const token = signToken(user);
        res.status(201).json({ ...user, token });
    } catch (err) {
        if (err.code === '23505') {
            return res.status(400).json({ error: 'An account with this email already exists.' });
        }
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/login', async (req, res) => {
    try {
        const { email, password } = req.body;
        if (!email || !password) {
            return res.status(400).json({ error: 'Email and password are required' });
        }
        const result = await pool.query(
            'SELECT * FROM wude_users WHERE LOWER(email) = LOWER($1)',
            [email.trim()]
        );
        if (result.rows.length === 0) {
            return res.status(401).json({ error: 'Invalid email or password' });
        }

        const rawUser = result.rows[0];
        const valid = await verifyPasswordAndUpgrade(rawUser, password);
        if (!valid) {
            return res.status(401).json({ error: 'Invalid email or password' });
        }

        const user = sanitizeSelfUser(rawUser);
        const token = signToken(user);
        res.json({ ...user, token });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/me', requireAuth, async (req, res) => {
    try {
        const result = await pool.query(`SELECT ${SELF_USER_COLUMNS} FROM wude_users WHERE id = $1`, [req.user.id]);
        if (result.rows.length === 0) return res.status(404).json({ error: 'User not found' });
        res.json(result.rows[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// --- User Profile Updates ---
app.put('/api/users/:id', requireAuth, requireSelf('id'), async (req, res) => {
    try {
        const userId = Number(req.params.id);
        const allowedFields = [
            'full_name', 'age', 'bio', 'location', 'profession', 'education',
            'income', 'marital_status', 'religion_practice', 'height',
            'children_plans', 'ethnicity', 'country_of_origin', 'looking_for',
            'marriage_timeline', 'photo_private', 'photo_url'
        ];

        if (req.body.age !== undefined) {
            const ageCheck = validateAdultAge(req.body.age);
            if (!ageCheck.valid) {
                return res.status(400).json({ error: ageCheck.error });
            }
            req.body.age = ageCheck.age;
        }

        const updates = [];
        const params = [];

        allowedFields.forEach((field) => {
            if (req.body[field] !== undefined) {
                params.push(req.body[field]);
                updates.push(`${field} = $${params.length}`);
            }
        });

        if (updates.length === 0) {
            return res.status(400).json({ error: 'No fields provided for update' });
        }

        params.push(userId);
        const query = `UPDATE wude_users SET ${updates.join(', ')} WHERE id = $${params.length} RETURNING *`;
        const result = await pool.query(query, params);
        if (result.rowCount === 0) {
            return res.status(404).json({ error: 'User not found' });
        }
        res.json(sanitizeSelfUser(result.rows[0]));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// --- Photo Upload ---
const handlePhotoUploadRoute = async (req, res) => {
    try {
        const userId = Number(req.user.id);
        if (!req.file) return res.status(400).json({ error: 'No file provided' });

        let photoUrl;
        if (req.file.buffer) {
            photoUrl = `data:${req.file.mimetype};base64,${req.file.buffer.toString('base64')}`;
        } else {
            photoUrl = req.file.path || req.file.secure_url;
            if (photoUrl && !photoUrl.startsWith('http')) {
                photoUrl = `/uploads/${path.basename(photoUrl)}`;
            }
        }

        await pool.query('UPDATE wude_users SET photo_url = $1 WHERE id = $2', [photoUrl, userId]);
        res.json({ success: true, photo_url: photoUrl });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};

app.post('/api/upload-photo', requireAuth, upload.single('photo'), handlePhotoUploadRoute);
app.post('/api/users/:id/photo', requireAuth, requireSelf('id'), upload.single('photo'), handlePhotoUploadRoute);

// --- Password Management & Account Deletion ---
app.post('/api/reset-password', async (req, res) => {
    if (isProd && process.env.ALLOW_UNVERIFIED_RESET !== 'true') {
        return res.status(501).json({ error: 'Direct password reset is disabled in production without email verification.' });
    }
    try {
        const { email, newPassword } = req.body;
        if (!email || !newPassword) {
            return res.status(400).json({ error: 'Email and new password are required' });
        }
        if (String(newPassword).length < 6) {
            return res.status(400).json({ error: 'New password must be at least 6 characters long.' });
        }
        const hashed = await bcrypt.hash(newPassword, 12);
        const result = await pool.query(
            'UPDATE wude_users SET password_hash = $1 WHERE LOWER(email) = LOWER($2) RETURNING id',
            [hashed, email.trim()]
        );
        if (result.rowCount === 0) {
            return res.status(404).json({ error: 'No account found with this email' });
        }
        res.json({ success: true, message: 'Password updated successfully' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/users/:id/change-password', requireAuth, requireSelf('id'), async (req, res) => {
    try {
        const { oldPassword, newPassword } = req.body;
        if (!oldPassword || !newPassword) {
            return res.status(400).json({ error: 'Both old and new passwords are required' });
        }
        if (String(newPassword).length < 6) {
            return res.status(400).json({ error: 'New password must be at least 6 characters long.' });
        }
        const check = await pool.query('SELECT id, password_hash FROM wude_users WHERE id = $1', [req.user.id]);
        if (check.rowCount === 0) return res.status(404).json({ error: 'User not found' });

        const valid = await verifyPasswordAndUpgrade(check.rows[0], oldPassword);
        if (!valid) {
            return res.status(401).json({ error: 'Incorrect current password' });
        }
        const hashed = await bcrypt.hash(newPassword, 12);
        await pool.query('UPDATE wude_users SET password_hash = $1 WHERE id = $2', [hashed, req.user.id]);
        res.json({ success: true, message: 'Password updated successfully' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/users/:id', requireAuth, requireSelf('id'), async (req, res) => {
    try {
        const deleted = await deleteUserAndRelatedData(Number(req.user.id));
        if (!deleted) return res.status(404).json({ error: 'User not found' });
        res.json({ success: true, message: 'Account deleted' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// --- Matching & Likes ---
app.post('/api/like', requireAuth, async (req, res) => {
    try {
        const senderId = Number(req.user.id);
        const receiverId = Number(req.body.receiverId);
        if (!Number.isInteger(receiverId) || receiverId === senderId) {
            return res.status(400).json({ error: 'Valid receiverId is required' });
        }
        if (await isBlockedBetween(senderId, receiverId)) {
            return res.status(403).json({ error: 'Cannot interact with this profile' });
        }

        const existingLike = await pool.query(
            'SELECT 1 FROM wude_likes WHERE sender_id = $1 AND receiver_id = $2',
            [senderId, receiverId]
        );
        const userRes = await pool.query('SELECT is_premium, premium_until FROM wude_users WHERE id = $1', [senderId]);
        const isPremium = hasActivePremium(userRes.rows[0]);
        let dailyLikesUsed = await getDailyLikesUsed(senderId);

        if (existingLike.rowCount === 0 && !isPremium && dailyLikesUsed >= DAILY_FREE_LIKE_LIMIT) {
            return res.status(402).json({
                error: `Daily free limit reached (${DAILY_FREE_LIKE_LIMIT} likes per 24h). Upgrade to Wude Elite for unlimited interests.`,
                upgradeRequired: true,
                limit: DAILY_FREE_LIKE_LIMIT,
                used: dailyLikesUsed
            });
        }

        if (existingLike.rowCount === 0) {
            await pool.query('INSERT INTO wude_likes (sender_id, receiver_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [senderId, receiverId]);
            dailyLikesUsed += 1;
        }

        const check = await pool.query('SELECT 1 FROM wude_likes WHERE sender_id = $1 AND receiver_id = $2', [receiverId, senderId]);
        if (check.rows.length > 0) {
            await pool.query(
                'INSERT INTO wude_matches (user_one, user_two) VALUES ($1, $2) ON CONFLICT DO NOTHING',
                [Math.min(senderId, receiverId), Math.max(senderId, receiverId)]
            );
            return res.json({ status: 'MATCHED', dailyLikesUsed, dailyLikesLimit: isPremium ? null : DAILY_FREE_LIKE_LIMIT });
        }
        res.json({ status: 'LIKED', dailyLikesUsed, dailyLikesLimit: isPremium ? null : DAILY_FREE_LIKE_LIMIT });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/like', requireAuth, async (req, res) => {
    try {
        const actorId = Number(req.user.id);
        const targetId = Number(req.body.receiverId);
        if (!Number.isInteger(targetId)) {
            return res.status(400).json({ error: 'Valid receiverId is required' });
        }

        await pool.query(
            'DELETE FROM wude_likes WHERE (sender_id = $1 AND receiver_id = $2) OR (sender_id = $2 AND receiver_id = $1)',
            [actorId, targetId]
        );
        await pool.query(
            'DELETE FROM wude_matches WHERE user_one = $1 AND user_two = $2',
            [Math.min(actorId, targetId), Math.max(actorId, targetId)]
        );
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/likes/:userId', requireAuth, requireSelf('userId'), async (req, res) => {
    try {
        const { type } = req.query;
        const selfId = Number(req.user.id);
        const cols = PUBLIC_PROFILE_COLUMNS.split(', ').map(c => `u.${c}`).join(', ');
        const blockFilter = `
            AND NOT EXISTS (
                SELECT 1 FROM wude_blocks b
                WHERE (b.blocker_id = $1 AND b.blocked_id = u.id)
                   OR (b.blocker_id = u.id AND b.blocked_id = $1)
            )
        `;

        let q;
        if (type === 'received') {
            q = `SELECT ${cols} FROM wude_users u JOIN wude_likes l ON u.id = l.sender_id WHERE l.receiver_id = $1 ${blockFilter}`;
        } else if (type === 'mutual') {
            q = `SELECT ${cols} FROM wude_users u
                 JOIN wude_matches m ON (u.id = m.user_one OR u.id = m.user_two)
                 WHERE (m.user_one = $1 OR m.user_two = $1) AND u.id != $1 ${blockFilter}`;
        } else {
            q = `SELECT ${cols} FROM wude_users u JOIN wude_likes l ON u.id = l.receiver_id WHERE l.sender_id = $1 ${blockFilter}`;
        }
        const result = await pool.query(q, [selfId]);
        if (type === 'received') {
            const viewerRes = await pool.query('SELECT is_premium, premium_until FROM wude_users WHERE id = $1', [selfId]);
            const isPremium = hasActivePremium(viewerRes.rows[0]);
            if (!isPremium) {
                const lockedRows = result.rows.map((row, idx) => ({
                    id: null,
                    full_name: `Admirer #${idx + 1}`,
                    age: row.age,
                    location: row.country_of_origin || 'Hidden Location',
                    photo_url: row.photo_url,
                    is_premium: row.is_premium,
                    locked: true
                }));
                return res.json(lockedRows);
            }
        }
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// --- Messaging ---
app.get('/api/conversations/:userId', requireAuth, requireSelf('userId'), async (req, res) => {
    try {
        const selfId = Number(req.user.id);
        const result = await pool.query(`
            SELECT m.id as match_id, u.id as user_id, u.full_name, u.photo_url
            FROM wude_matches m
            JOIN wude_users u ON (m.user_one = u.id OR m.user_two = u.id)
            WHERE (m.user_one = $1 OR m.user_two = $1)
              AND u.id != $1
              AND NOT EXISTS (
                  SELECT 1 FROM wude_blocks b
                  WHERE (b.blocker_id = $1 AND b.blocked_id = u.id)
                     OR (b.blocker_id = u.id AND b.blocked_id = $1)
              )
        `, [selfId]);
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/messages/:id1/:id2', requireAuth, async (req, res) => {
    try {
        const id1 = Number(req.params.id1);
        const id2 = Number(req.params.id2);
        const selfId = Number(req.user.id);

        if (selfId !== id1 && selfId !== id2) {
            return res.status(403).json({ error: 'Forbidden: you can only view your own conversations' });
        }
        if (await isBlockedBetween(id1, id2)) {
            return res.json([]);
        }

        const result = await pool.query(`
            SELECT * FROM wude_messages
            WHERE match_id IN (
                SELECT id FROM wude_matches
                WHERE (user_one = $1 AND user_two = $2)
                   OR (user_one = $2 AND user_two = $1)
            )
            ORDER BY created_at ASC
        `, [id1, id2]);
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/matches/:matchId/messages', requireAuth, async (req, res) => {
    try {
        const matchId = Number(req.params.matchId);
        const selfId = Number(req.user.id);
        const matchRes = await pool.query('SELECT user_one, user_two FROM wude_matches WHERE id = $1', [matchId]);
        if (matchRes.rowCount === 0) return res.status(404).json({ error: 'Match not found' });

        const { user_one, user_two } = matchRes.rows[0];
        if (selfId !== user_one && selfId !== user_two) {
            return res.status(403).json({ error: 'Forbidden' });
        }

        const result = await pool.query('SELECT * FROM wude_messages WHERE match_id = $1 ORDER BY created_at ASC', [matchId]);
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/messages', requireAuth, async (req, res) => {
    try {
        const senderId = Number(req.user.id);
        const receiverId = Number(req.body.receiverId);
        const content = typeof req.body.content === 'string' ? req.body.content.trim() : '';

        if (!Number.isInteger(receiverId) || !content) {
            return res.status(400).json({ error: 'receiverId and message content are required' });
        }
        if (await isBlockedBetween(senderId, receiverId)) {
            return res.status(403).json({ error: 'Cannot message this user' });
        }

        const m = await pool.query(
            'SELECT id FROM wude_matches WHERE (user_one = $1 AND user_two = $2) OR (user_one = $2 AND user_two = $1)',
            [senderId, receiverId]
        );
        if (m.rows.length === 0) return res.status(403).json({ error: 'No match' });

        const result = await pool.query(
            'INSERT INTO wude_messages (match_id, sender_id, content) VALUES ($1, $2, $3) RETURNING *',
            [m.rows[0].id, senderId, content]
        );
        res.json(result.rows[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// --- Safety: Block & Report ---
app.get('/api/blocks', requireAuth, async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT u.id, u.full_name, u.location, u.photo_url, b.created_at AS blocked_at
            FROM wude_blocks b
            JOIN wude_users u ON u.id = b.blocked_id
            WHERE b.blocker_id = $1
            ORDER BY b.created_at DESC
        `, [req.user.id]);
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/block', requireAuth, async (req, res) => {
    try {
        const blockerId = Number(req.user.id);
        const blockedId = Number(req.body.blockedId);
        if (!Number.isInteger(blockedId) || blockedId === blockerId) {
            return res.status(400).json({ error: 'Valid blockedId is required' });
        }

        await pool.query(
            'INSERT INTO wude_blocks (blocker_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
            [blockerId, blockedId]
        );
        await pool.query(
            'DELETE FROM wude_likes WHERE (sender_id = $1 AND receiver_id = $2) OR (sender_id = $2 AND receiver_id = $1)',
            [blockerId, blockedId]
        );
        await pool.query(
            'DELETE FROM wude_matches WHERE user_one = $1 AND user_two = $2',
            [Math.min(blockerId, blockedId), Math.max(blockerId, blockedId)]
        );
        res.json({ success: true, message: 'User blocked' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/block/:blockedId', requireAuth, async (req, res) => {
    try {
        const blockerId = Number(req.user.id);
        const blockedId = Number(req.params.blockedId);
        if (!Number.isInteger(blockedId)) {
            return res.status(400).json({ error: 'Valid blockedId is required' });
        }
        await pool.query('DELETE FROM wude_blocks WHERE blocker_id = $1 AND blocked_id = $2', [blockerId, blockedId]);
        res.json({ success: true, message: 'User unblocked' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/report', requireAuth, async (req, res) => {
    try {
        const reporterId = Number(req.user.id);
        const reportedId = Number(req.body.reportedId);
        const reason = typeof req.body.reason === 'string' ? req.body.reason.trim() : '';
        const details = typeof req.body.details === 'string' ? req.body.details.trim() : null;

        if (!Number.isInteger(reportedId) || reportedId === reporterId) {
            return res.status(400).json({ error: 'Valid reportedId is required' });
        }
        if (!reason) {
            return res.status(400).json({ error: 'Report reason is required' });
        }

        const userCheck = await pool.query('SELECT id FROM wude_users WHERE id = $1', [reportedId]);
        if (userCheck.rowCount === 0) {
            return res.status(404).json({ error: 'Reported profile not found' });
        }

        const result = await pool.query(
            'INSERT INTO wude_reports (reporter_id, reported_id, reason, details) VALUES ($1, $2, $3, $4) RETURNING *',
            [reporterId, reportedId, reason, details]
        );
        res.status(201).json({ success: true, report: result.rows[0] });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// --- Admin Moderation Endpoints ---
app.get('/api/admin/reports', requireAdmin, async (req, res) => {
    try {
        const { status } = req.query;
        const params = [];
        let where = '';
        if (status) {
            params.push(status);
            where = 'WHERE r.status = $1';
        }
        const result = await pool.query(`
            SELECT r.id, r.reason, r.details, r.status, r.created_at,
                   rep.id AS reporter_id, rep.full_name AS reporter_name, rep.email AS reporter_email,
                   tar.id AS reported_id, tar.full_name AS reported_name, tar.email AS reported_email
            FROM wude_reports r
            JOIN wude_users rep ON rep.id = r.reporter_id
            JOIN wude_users tar ON tar.id = r.reported_id
            ${where}
            ORDER BY r.created_at DESC
        `, params);
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.patch('/api/admin/reports/:reportId', requireAdmin, async (req, res) => {
    try {
        const reportId = Number(req.params.reportId);
        const { status } = req.body;
        const allowed = new Set(['pending', 'reviewed', 'action_taken', 'dismissed']);
        if (!allowed.has(status)) {
            return res.status(400).json({ error: 'Invalid report status' });
        }
        const result = await pool.query(
            'UPDATE wude_reports SET status = $1 WHERE id = $2 RETURNING *',
            [status, reportId]
        );
        if (result.rowCount === 0) return res.status(404).json({ error: 'Report not found' });
        res.json(result.rows[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/admin/users/:id', requireAdmin, async (req, res) => {
    try {
        const targetId = Number(req.params.id);
        if (!Number.isInteger(targetId)) {
            return res.status(400).json({ error: 'Invalid user ID' });
        }
        const deleted = await deleteUserAndRelatedData(targetId);
        if (!deleted) return res.status(404).json({ error: 'User not found' });
        res.json({ success: true, message: 'Abusive profile removed' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// --- Monetization: Elite Plans, Subscriptions & Concierge Matchmaking ---
app.get('/api/plans', requireAuth, async (req, res) => {
    try {
        const userRes = await pool.query('SELECT is_premium, premium_plan, premium_until FROM wude_users WHERE id = $1', [req.user.id]);
        const userRow = userRes.rows[0];
        const isPremium = hasActivePremium(userRow);
        const dailyLikesUsed = await getDailyLikesUsed(req.user.id);
        res.json({
            plans: Object.values(ELITE_PLANS),
            is_premium: isPremium,
            premium_plan: isPremium ? userRow.premium_plan : null,
            premium_until: isPremium ? userRow.premium_until : null,
            dailyLikesLimit: DAILY_FREE_LIKE_LIMIT,
            dailyLikesUsed,
            allowDevUpgrade: !isProd
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/subscriptions/verify', requireAuth, async (req, res) => {
    try {
        const userId = Number(req.user.id);
        const { planId, provider = 'google_play', purchaseToken = '' } = req.body;
        const plan = ELITE_PLANS[planId];
        if (!plan) {
            return res.status(400).json({ error: 'Invalid Elite plan selected' });
        }

        if (provider === 'dev_test') {
            if (isProd) {
                return res.status(403).json({ error: 'Test upgrades are disabled in production. Use Google Play Billing.' });
            }
        } else if (provider === 'google_play') {
            if (!purchaseToken || String(purchaseToken).trim().length < 8) {
                return res.status(400).json({ error: 'Valid Google Play purchaseToken is required' });
            }
            if (isProd && !process.env.GOOGLE_PLAY_VERIFY_URL) {
                return res.status(501).json({ error: 'Google Play server receipt verification is not configured yet.' });
            }
            if (process.env.GOOGLE_PLAY_VERIFY_URL) {
                const verifyRes = await fetch(process.env.GOOGLE_PLAY_VERIFY_URL, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ productId: plan.googlePlayProductId, purchaseToken, userId })
                });
                if (!verifyRes.ok) {
                    return res.status(402).json({ error: 'Could not verify Google Play purchase' });
                }
            }
        } else {
            return res.status(400).json({ error: 'Unsupported billing provider' });
        }

        const expiresAt = new Date(Date.now() + plan.days * 24 * 60 * 60 * 1000);
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            const subRes = await client.query(
                'INSERT INTO wude_subscriptions (user_id, plan_id, provider, purchase_token, status, expires_at) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *',
                [userId, plan.id, provider, purchaseToken || `dev-${Date.now()}`, 'active', expiresAt]
            );
            const userRes = await client.query(
                `UPDATE wude_users SET is_premium = TRUE, premium_plan = $1, premium_until = $2 WHERE id = $3 RETURNING ${SELF_USER_COLUMNS}`,
                [plan.id, expiresAt, userId]
            );
            await client.query('COMMIT');
            res.json({ success: true, user: userRes.rows[0], subscription: subRes.rows[0] });
        } catch (err) {
            await client.query('ROLLBACK');
            throw err;
        } finally {
            client.release();
        }
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/admin/users/:id/premium', requireAdmin, async (req, res) => {
    try {
        const targetId = Number(req.params.id);
        const { active = true, planId = 'elite_monthly', days = 30 } = req.body;
        if (!Number.isInteger(targetId)) return res.status(400).json({ error: 'Invalid user ID' });

        const expiresAt = active ? new Date(Date.now() + Number(days) * 24 * 60 * 60 * 1000) : null;
        const result = await pool.query(
            `UPDATE wude_users SET is_premium = $1, premium_plan = $2, premium_until = $3 WHERE id = $4 RETURNING ${SELF_USER_COLUMNS}`,
            [Boolean(active), active ? planId : null, expiresAt, targetId]
        );
        if (result.rowCount === 0) return res.status(404).json({ error: 'User not found' });
        res.json({ success: true, user: result.rows[0] });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/concierge', requireAuth, async (req, res) => {
    try {
        const userId = Number(req.user.id);
        const criteria = typeof req.body.criteria === 'string' ? req.body.criteria.trim() : '';
        const preferredCallTime = typeof req.body.preferredCallTime === 'string' ? req.body.preferredCallTime.trim() : '';
        const contactPhone = typeof req.body.contactPhone === 'string' ? req.body.contactPhone.trim() : null;

        if (!criteria) {
            return res.status(400).json({ error: 'Please describe your partner criteria' });
        }

        const result = await pool.query(
            'INSERT INTO wude_concierge_requests (user_id, criteria, preferred_call_time, contact_phone) VALUES ($1, $2, $3, $4) RETURNING *',
            [userId, criteria, preferredCallTime || null, contactPhone]
        );
        res.status(201).json({ success: true, request: result.rows[0] });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/concierge/my', requireAuth, async (req, res) => {
    try {
        const result = await pool.query(
            'SELECT id, criteria, preferred_call_time, contact_phone, status, created_at FROM wude_concierge_requests WHERE user_id = $1 ORDER BY created_at DESC',
            [req.user.id]
        );
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/admin/concierge', requireAdmin, async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT c.id, c.criteria, c.preferred_call_time, c.contact_phone, c.status, c.created_at,
                   u.id AS user_id, u.full_name, u.email, u.location
            FROM wude_concierge_requests c
            JOIN wude_users u ON u.id = c.user_id
            ORDER BY c.created_at DESC
        `);
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.patch('/api/admin/concierge/:id', requireAdmin, async (req, res) => {
    try {
        const reqId = Number(req.params.id);
        const { status } = req.body;
        const allowed = new Set(['pending', 'contacted', 'matched', 'closed']);
        if (!allowed.has(status)) return res.status(400).json({ error: 'Invalid status' });

        const result = await pool.query(
            'UPDATE wude_concierge_requests SET status = $1 WHERE id = $2 RETURNING *',
            [status, reqId]
        );
        if (result.rowCount === 0) return res.status(404).json({ error: 'Concierge request not found' });
        res.json(result.rows[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Upload & general error handler
app.use((err, req, res, next) => {
    if (err instanceof multer.MulterError || err.message?.includes('images are allowed')) {
        return res.status(400).json({ error: err.message });
    }
    next(err);
});

app.listen(port, () => console.log(`Wude running on ${port}`));
