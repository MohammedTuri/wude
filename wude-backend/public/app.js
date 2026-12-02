console.log("Wude Engine: Online");

const isNativeApp = Boolean(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
const API_ORIGIN = (window.WUDE_API_ORIGIN || (isNativeApp ? 'http://10.0.2.2:5001' : '')).replace(/\/$/, '');
const API_URL = `${API_ORIGIN}/api`;
const DEFAULT_PHOTO = 'https://images.unsplash.com/photo-1523824921871-d6f1a31951bc';

function resolveMediaUrl(url) {
    if (!url) return DEFAULT_PHOTO;
    if (url.startsWith('/uploads/') && API_ORIGIN) {
        return `${API_ORIGIN}${url}`;
    }
    return url;
}

function getAuthToken() {
    return window.currentUser?.token || '';
}

async function authFetch(url, options = {}) {
    const headers = new Headers(options.headers || {});
    const token = getAuthToken();
    if (token) {
        headers.set('Authorization', `Bearer ${token}`);
    }
    const response = await fetch(url, { ...options, headers });
    if (response.status === 401) {
        if (window.chatPollInterval) clearInterval(window.chatPollInterval);
        localStorage.removeItem('wude_user');
        window.currentUser = null;
        exitAppMode();
        const hero = document.querySelector('.hero');
        if (hero) hero.style.display = 'flex';
        throw new Error('Your session expired. Please sign in again.');
    }
    return response;
}

// Global state initialization
window.currentCountry = 'All';
window.selectedGender = 'woman';
window.currentUser = null;

// UI Functions (Available immediately)
window.toggleAuth = function(type) {
    console.log("toggleAuth call:", type);
    const regForm = document.getElementById('register-form');
    const loginForm = document.getElementById('login-form');
    const tabReg = document.getElementById('tab-register');
    const tabLogin = document.getElementById('tab-login');
    const authTitle = document.getElementById('auth-title');
    const authSubtitle = document.querySelector('.auth-subtitle');
    const authSection = document.getElementById('auth-section');
    const forgotSection = document.getElementById('forgot-password-section');

    if (forgotSection) forgotSection.style.display = 'none';
    if (authSection) authSection.style.display = 'block';

    if (type === 'register') {
        if (regForm) regForm.style.display = 'flex';
        if (loginForm) loginForm.style.display = 'none';
        if (authTitle) authTitle.innerText = 'Create Account';
        if (authSubtitle) authSubtitle.innerText = 'Begin your journey toward a lifelong union';
        if (tabReg) tabReg.classList.add('active');
        if (tabLogin) tabLogin.classList.remove('active');
    } else {
        if (regForm) regForm.style.display = 'none';
        if (loginForm) loginForm.style.display = 'block';
        if (authTitle) authTitle.innerText = 'Welcome Back';
        if (authSubtitle) authSubtitle.innerText = 'Sign in to continue your journey';
        if (tabLogin) tabLogin.classList.add('active');
        if (tabReg) tabReg.classList.remove('active');
    }
}

async function handleAuth(event, type) {
    if (event) event.preventDefault();
    console.log(`Auth Triggered: ${type}`);
    
    const form = event.target;
    const btn = form.querySelector('button[type="submit"]');
    const originalText = btn ? btn.innerText : '...';
    if (btn) btn.innerText = 'Verifying...';

    let payload;
    try {
        if (type === 'register') {
            const pass = document.getElementById('reg-pass').value;
            const confirmPass = document.getElementById('reg-pass-confirm').value;
            if (pass !== confirmPass) {
                alert("Passwords do not match.");
                if (btn) btn.innerText = originalText;
                return;
            }
            payload = {
                email: document.getElementById('reg-email').value.trim(),
                password: pass,
                full_name: document.getElementById('reg-name').value,
                location: document.getElementById('reg-location').value,
                age: parseInt(document.getElementById('reg-age').value) || 25,
                gender: document.getElementById('reg-gender').value,
                height: document.getElementById('reg-height').value,
                profession: document.getElementById('reg-profession').value,
                education: document.getElementById('reg-education').value,
                marital_status: document.getElementById('reg-marital').value,
                religion_practice: document.getElementById('reg-religion').value,
                marriage_timeline: document.getElementById('reg-timeline').value,
                children_plans: document.getElementById('reg-children').value,
                income: document.getElementById('reg-income').value,
                bio: document.getElementById('reg-bio').value,
                ethnicity: document.getElementById('reg-ethnicity').value,
                country_of_origin: document.getElementById('reg-country').value
            };
        } else {
            payload = {
                email: document.getElementById('login-email').value.trim(),
                password: document.getElementById('login-pass').value
            };
        }

        console.log(`Sending ${type} payload:`, payload);
        const response = await fetch(`${API_URL}/${type}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        
        console.log(`${type} response status:`, response.status);
        const data = await response.json();
        console.log(`${type} response data:`, data);

        if (data.error) {
            if (btn) btn.innerText = originalText;
            alert(data.error);
            return;
        }
        if (!data.token) {
            if (btn) btn.innerText = originalText;
            alert("Backend server is running an older version without session tokens. Please restart node server.js.");
            return;
        }

        localStorage.setItem('wude_user', JSON.stringify(data));
        window.currentUser = data;
        if (btn) btn.innerText = originalText;
        
        // Transition
        enterAppMode();
        window.showFeed();

    } catch (err) {
        console.error("Auth Exception:", err);
        if (btn) btn.innerText = originalText;
        alert("Server connection lost. Please check if the backend is running.");
    }
}

window.handleAuth = handleAuth;

window.logout = function() {
    localStorage.removeItem('wude_user');
    window.location.reload();
}

window.showForgotPassword = function() {
    const authSection = document.getElementById('auth-section');
    const forgotSection = document.getElementById('forgot-password-section');
    if (authSection) authSection.style.display = 'none';
    if (forgotSection) forgotSection.style.display = 'block';
};

window.handleResetPassword = async function(event) {
    event.preventDefault();
    const emailInput = document.getElementById('reset-email');
    const newPassInput = document.getElementById('reset-new-pass');
    if (!emailInput || !newPassInput) return;
    const email = emailInput.value.trim();
    const newPassword = newPassInput.value;

    const btn = event.target.querySelector('button[type="submit"]');
    const originalText = btn ? btn.innerText : '';
    if (btn) {
        btn.innerText = 'Resetting...';
        btn.disabled = true;
    }

    try {
        const res = await fetch(`${API_URL}/reset-password`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, newPassword })
        });
        const data = await res.json();
        if (data.error) throw new Error(data.error);

        alert("Password updated successfully! Please login with your new password.");
        const forgotSection = document.getElementById('forgot-password-section');
        const authSection = document.getElementById('auth-section');
        if (forgotSection) forgotSection.style.display = 'none';
        if (authSection) authSection.style.display = 'block';
        window.toggleAuth('login');
    } catch (err) {
        alert("Password reset failed: " + err.message);
    } finally {
        if (btn) {
            btn.innerText = originalText;
            btn.disabled = false;
        }
    }
};

document.addEventListener('DOMContentLoaded', () => {
    // Add Form Listeners
    const loginForm = document.getElementById('login-form');
    const registerForm = document.getElementById('register-form');
    
    if (loginForm) {
        loginForm.addEventListener('submit', (e) => {
            e.preventDefault();
            handleAuth(e, 'login');
        });
    }
    
    if (registerForm) {
        registerForm.addEventListener('submit', (e) => {
            e.preventDefault();
            handleAuth(e, 'register');
        });
    }

    const savedUser = localStorage.getItem('wude_user');
    if (savedUser) {
        try {
            window.currentUser = JSON.parse(savedUser);
            if (window.currentUser && window.currentUser.id && window.currentUser.token) {
                enterAppMode();
                window.showFeed();
            } else {
                localStorage.removeItem('wude_user');
                window.currentUser = null;
                exitAppMode();
            }
        } catch (e) {
            localStorage.removeItem('wude_user');
            window.currentUser = null;
            exitAppMode();
        }
    } else {
        exitAppMode();
    }
});

function enterAppMode() {
    document.documentElement.classList.add('app-mode');
    const rail = document.getElementById('desktop-icon-rail');
    if (rail) rail.style.display = '';
    const bottomNav = document.getElementById('bottom-nav');
    if (bottomNav) bottomNav.style.display = 'flex';
    const loginLink = document.getElementById('login-link');
    const logoutBtn = document.getElementById('logout-btn');
    if (loginLink) loginLink.style.display = 'none';
    if (logoutBtn) logoutBtn.style.display = 'inline-flex';
}

function exitAppMode() {
    document.documentElement.classList.remove('app-mode');
    const rail = document.getElementById('desktop-icon-rail');
    if (rail) rail.style.display = 'none';
    const bottomNav = document.getElementById('bottom-nav');
    if (bottomNav) bottomNav.style.display = 'none';
    const loginLink = document.getElementById('login-link');
    const logoutBtn = document.getElementById('logout-btn');
    if (loginLink) loginLink.style.display = 'inline-flex';
    if (logoutBtn) logoutBtn.style.display = 'none';
}

function requireAuth() {
    if (!window.currentUser || !window.currentUser.id || !window.currentUser.token) {
        localStorage.removeItem('wude_user');
        window.currentUser = null;
        exitAppMode();
        const hero = document.querySelector('.hero');
        if (hero) hero.style.display = 'flex';
        return false;
    }
    return true;
}

function hideAllSections() {
    const sections = ['feed', 'discovery-view', 'chat-view', 'likes-view', 'photo-manager-view', 'notifications-view', 'assisted-view', 'settings-view'];
    sections.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = 'none';
    });
    
    const hero = document.querySelector('.hero');
    if (hero) hero.style.display = 'none';

    // Clear active states on rail
    document.querySelectorAll('.rail-item').forEach(item => item.classList.remove('active'));
}

window.showFeed = function() {
    if (!requireAuth()) return;
    hideAllSections();
    const feed = document.getElementById('feed');
    if (feed) feed.style.display = 'block';
    
    // Within feed, show grid and filter, hide profile
    const profileView = document.getElementById('profile-view');
    const filterBar = document.getElementById('filter-bar');
    const feedGrid = document.querySelector('.feed-grid');
    
    if (profileView) profileView.style.display = 'none';
    if (filterBar) filterBar.style.display = 'flex';
    if (feedGrid) feedGrid.style.display = 'grid';
    
    const railFeed = document.getElementById('rail-feed');
    if (railFeed) railFeed.classList.add('active');

    if (window.currentUser) {
        window.selectedGender = window.currentUser.gender;
    }
    loadProfiles();
}

window.showPhotoManager = function() {
    if (!requireAuth()) return;
    hideAllSections();
    const sec = document.getElementById('photo-manager-view');
    if (sec) sec.style.display = 'block';
    const railPhoto = document.getElementById('rail-photo');
    if (railPhoto) railPhoto.classList.add('active');
    loadUserPhotos();
};

window.updateUploadLabel = function(input) {
    const labelText = document.getElementById('upload-label-text');
    const submitBtn = document.getElementById('photo-submit-btn');
    if (input && input.files && input.files[0]) {
        if (labelText) {
            labelText.textContent = "Selected: " + input.files[0].name;
            labelText.style.color = "var(--primary)";
        }
        if (submitBtn) submitBtn.style.display = "block";
    }
};

async function loadUserPhotos() {
    const grid = document.getElementById('photo-gallery-grid');
    if (!grid) return;
    grid.innerHTML = 'Loading gallery...';

    // Real photo from currentUser
    const photos = [
        { url: resolveMediaUrl(window.currentUser.photo_url), primary: true }
    ];

    let html = '';
    photos.forEach(p => {
        html += `
            <div style="position: relative; height: 200px; border-radius: 8px; overflow: hidden; border: 2px solid ${p.primary ? 'var(--primary)' : 'var(--border)'};">
                <img src="${p.url}" onerror="this.onerror=null; this.src=DEFAULT_PHOTO;" style="width: 100%; height: 100%; object-fit: cover;">
                ${p.primary ? '<div style="position: absolute; top: 10px; left: 10px; background: var(--primary); color: white; padding: 2px 8px; border-radius: 6px; font-size: 0.7rem;">Primary</div>' : ''}
            </div>
        `;
    });
    grid.innerHTML = html;
}

window.handlePhotoUpload = async function(event) {
    event.preventDefault();
    const fileInput = document.getElementById('photo-file-input');
    const file = fileInput.files[0];
    if (!file) return;

    const btn = event.target.querySelector('button');
    const originalText = btn.innerText;
    btn.innerText = 'Uploading...';
    btn.disabled = true;

    const formData = new FormData();
    formData.append('photo', file);

    try {
        const response = await authFetch(`${API_URL}/users/${window.currentUser.id}/photo`, {
            method: 'POST',
            body: formData
        });
        const data = await response.json();

        if (data.error) {
            alert(data.error);
        } else {
            // Update local user state
            window.currentUser.photo_url = data.photo_url;
            localStorage.setItem('wude_user', JSON.stringify(window.currentUser));
            alert("Profile picture updated successfully!");
            loadUserPhotos();
        }
    } catch (err) {
        console.error(err);
        alert("Photo upload failed.");
    } finally {
        btn.innerText = originalText;
        btn.disabled = false;
        fileInput.value = '';
    }
}

let countrySearchDebounceTimer = null;
window.handleCountrySearch = function(query) {
    if (countrySearchDebounceTimer) clearTimeout(countrySearchDebounceTimer);
    countrySearchDebounceTimer = setTimeout(() => {
        window.currentCountry = query ? query.trim() : 'All';
        loadProfiles();
    }, 250);
};

window.clearCountrySearch = function() {
    const input = document.getElementById('country-filter');
    if (input) input.value = '';
    window.currentCountry = 'All';
    loadProfiles();
};

async function loadProfiles() {
    const feedGrid = document.querySelector('.feed-grid');
    if (!feedGrid) return;
    feedGrid.innerHTML = '<div style="grid-column: 1/-1; padding: 60px; text-align: center; color: #999;">Seeking soulful connections...</div>';

    try {
        const url = `${API_URL}/profiles?gender=${window.selectedGender}&country=${window.currentCountry}`;
        const response = await authFetch(url);
        const profiles = await response.json();
        
        let html = '';
        profiles.forEach((profile, index) => {
            html += `
                <div class="profile-card animate-up" style="animation-delay: ${index * 0.06}s;" onclick="openProfileModal(${profile.id})">
                    <div class="profile-card-media">
                        <img src="${resolveMediaUrl(profile.photo_url)}" onerror="this.onerror=null; this.src=DEFAULT_PHOTO;" class="profile-img" alt="${profile.full_name}">
                        ${profile.is_premium ? '<div class="card-badge elite"><i class="ph-fill ph-crown"></i> Elite</div>' : ''}
                        <div class="profile-info">
                            <div class="profile-name">${profile.full_name}, ${profile.age}</div>
                            <div class="profile-meta"><i class="ph-fill ph-map-pin"></i> ${profile.location || 'Global'}</div>
                        </div>
                    </div>
                </div>
            `;
        });
        feedGrid.innerHTML = html || '<div style="grid-column: 1/-1; padding: 40px; text-align:center; color:#999;">No results found.</div>';
    } catch (err) {
        console.error(err);
    }
}

window.showDiscovery = function(filters = {}) {
    if (!requireAuth()) return;
    hideAllSections();
    document.getElementById('discovery-view').style.display = 'block';
    const railDiscovery = document.getElementById('rail-discovery');
    if (railDiscovery) railDiscovery.classList.add('active');
    loadDiscoveryProfiles(filters);
}

async function loadDiscoveryProfiles(filters = {}) {
    const grid = document.getElementById('discovery-grid');
    if (!grid) return;
    grid.innerHTML = '<div style="grid-column: 1/-1; padding: 60px; text-align: center; color: #999;">Searching the Discovery Hub...</div>';

    try {
        let url = `${API_URL}/profiles?gender=${window.selectedGender}`;
        for (const key in filters) {
            if (filters[key] && filters[key] !== 'All') {
                url += `&${key}=${encodeURIComponent(filters[key])}`;
            }
        }

        const response = await authFetch(url);
        const profiles = await response.json();
        
        let html = '';
        profiles.forEach((profile, index) => {
            html += `
                <div class="profile-card animate-up" style="animation-delay: ${index * 0.06}s;" onclick="openProfileModal(${profile.id})">
                    <div class="profile-card-media" style="height: 310px;">
                        <img src="${resolveMediaUrl(profile.photo_url)}" onerror="this.onerror=null; this.src=DEFAULT_PHOTO;" class="profile-img" alt="${profile.full_name}">
                        ${filters.sort === 'newest' ? '<div class="card-badge-left">New</div>' : ''}
                        ${profile.is_premium ? '<div class="card-badge elite"><i class="ph-fill ph-crown"></i> Elite</div>' : ''}
                        <div class="profile-info">
                            <div class="profile-name">${profile.full_name}, ${profile.age}</div>
                            <div class="profile-meta"><i class="ph-fill ph-map-pin"></i> ${profile.location || 'Global'}</div>
                        </div>
                    </div>
                </div>
            `;
        });
        grid.innerHTML = html || '<div style="grid-column: 1/-1; padding: 60px; text-align: center; color: #999;">No partners found matching these filters. Try broadening your search!</div>';
    } catch (err) {
        console.error(err);
    }
}

window.applyDiscoveryFilters = function() {
    const filters = {
        minAge: document.getElementById('exp-min-age').value,
        maxAge: document.getElementById('exp-max-age').value,
        country: document.getElementById('exp-country').value,
        maritalStatus: document.getElementById('exp-marital').value,
        religion: document.getElementById('exp-religion').value,
        education: document.getElementById('exp-education').value
    };
    loadDiscoveryProfiles(filters);
}

window.resetDiscoveryFilters = function() {
    document.getElementById('exp-min-age').value = '';
    document.getElementById('exp-max-age').value = '';
    document.getElementById('exp-country').value = '';
    document.getElementById('exp-marital').value = 'All';
    document.getElementById('exp-religion').value = 'All';
    document.getElementById('exp-education').value = 'All';
    loadDiscoveryProfiles();
}

window.showChat = function() {
    if (!requireAuth()) return;
    hideAllSections();
    document.getElementById('chat-view').style.display = 'block';
    const railChat = document.getElementById('rail-chat');
    if (railChat) railChat.classList.add('active');
    
    // Update Right Sidebar Profile
    const img = document.getElementById('chat-user-img');
    const name = document.getElementById('chat-user-name');
    const id = document.getElementById('chat-user-id');
    
    if (window.currentUser) {
        if (img) img.src = resolveMediaUrl(window.currentUser.photo_url);
        if (name) name.innerText = window.currentUser.full_name;
        if (id) id.innerText = `Member ID: ${window.currentUser.id}419`;
    }

    refreshMembershipSummary();
    loadConversations();
}

async function refreshMembershipSummary() {
    const tierEl = document.getElementById('chat-membership-tier');
    const upgradeBtn = document.getElementById('chat-upgrade-btn');
    if (!tierEl && !upgradeBtn) return;

    try {
        const res = await authFetch(`${API_URL}/plans`);
        const info = await res.json();
        if (info.is_premium) {
            if (tierEl) {
                const until = info.premium_until ? ` (until ${new Date(info.premium_until).toLocaleDateString()})` : '';
                tierEl.innerHTML = `<i class="ph-fill ph-crown"></i> Wude Elite Active${until}`;
            }
            if (upgradeBtn) upgradeBtn.innerText = 'Manage Elite Plan';
        } else {
            const remaining = Math.max(0, (info.dailyLikesLimit || 5) - (info.dailyLikesUsed || 0));
            if (tierEl) tierEl.innerText = `Standard Membership • ${remaining}/${info.dailyLikesLimit || 5} free likes left today`;
            if (upgradeBtn) upgradeBtn.innerText = 'Upgrade to Elite';
        }
    } catch (e) {
        console.error('Failed to load plan summary', e);
    }
}

async function loadConversations() {
    const list = document.getElementById('conversations-list');
    if (!list) return;
    list.innerHTML = 'Loading conversations...';

    try {
        // Fetch mutual matches
        const response = await authFetch(`${API_URL}/likes/${window.currentUser.id}?type=mutual`);
        const matches = await response.json();
        
        if (matches.length === 0) {
            list.innerHTML = '<div style="color: #999; font-size: 0.9rem;">No matches yet. Keep exploring to find your beloved!</div>';
            return;
        }

        let html = '';
        matches.forEach(chat => {
            html += `
                <div onclick="openChatPanel(${chat.id}, '${chat.full_name.replace(/'/g,"\\'")}', '${resolveMediaUrl(chat.photo_url).replace(/'/g,"\\'")}')" style="display: flex; align-items: center; gap: 15px; padding: 15px; border-radius: 15px; cursor: pointer; transition: background 0.3s;" onmouseover="this.style.background='#fcf8f9'" onmouseout="this.style.background='transparent'">
                    <div style="position: relative;">
                        <img src="${resolveMediaUrl(chat.photo_url)}" onerror="this.onerror=null; this.src='${DEFAULT_PHOTO}';" style="width: 50px; height: 50px; border-radius: 50%; object-fit: cover;">
                    </div>
                    <div style="flex: 1;">
                        <div style="display: flex; justify-content: space-between; margin-bottom: 3px;">
                            <span style="font-weight: 700; color: #333;">${chat.full_name}</span>
                        </div>
                        <div style="font-size: 0.9rem; color: #666; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 200px;">Click to open chat</div>
                    </div>
                </div>
            `;
        });
        list.innerHTML = html;
    } catch (err) {
        console.error("Error loading conversations", err);
        list.innerHTML = '<div style="color: red; font-size: 0.9rem;">Failed to load conversations.</div>';
    }
}

window.currentChatMatchId = null;
window.chatPollInterval = null;
window.lastMessageCount = 0;

window.openChatPanel = function(matchId, matchName, matchPhoto) {
    window.currentChatMatchId = matchId;
    window.lastMessageCount = 0;

    const statsPanel = document.getElementById('user-stats-panel');
    const chatPanel = document.getElementById('active-chat-panel');
    const convMain = document.getElementById('conversations-main');

    if (statsPanel) statsPanel.style.display = 'none';
    if (chatPanel) chatPanel.style.display = 'flex';

    if (window.innerWidth <= 768 && convMain) {
        convMain.style.display = 'none';
    }

    document.getElementById('active-chat-img').src = matchPhoto || DEFAULT_PHOTO;
    document.getElementById('active-chat-name').innerText = matchName;
    document.getElementById('active-chat-messages').innerHTML = '<div style="text-align: center; color: #999; margin-top: 20px;">Loading messages...</div>';

    loadMessages();
    if (window.chatPollInterval) clearInterval(window.chatPollInterval);
    window.chatPollInterval = setInterval(loadMessages, 3000);
}

window.closeChatPanel = function() {
    if (window.chatPollInterval) clearInterval(window.chatPollInterval);
    window.currentChatMatchId = null;

    const statsPanel = document.getElementById('user-stats-panel');
    const chatPanel = document.getElementById('active-chat-panel');
    const convMain = document.getElementById('conversations-main');

    if (statsPanel) statsPanel.style.display = 'block';
    if (chatPanel) chatPanel.style.display = 'none';

    if (window.innerWidth <= 768 && convMain) {
        convMain.style.display = 'block';
    }
}

async function loadMessages() {
    if (!window.currentChatMatchId || !window.currentUser) return;
    
    try {
        const response = await authFetch(`${API_URL}/messages/${window.currentUser.id}/${window.currentChatMatchId}`);
        const messages = await response.json();
        
        const container = document.getElementById('active-chat-messages');
        if (messages.length === 0) {
            if (window.lastMessageCount !== 0 || container.innerHTML.includes('Loading...')) {
                container.innerHTML = '<div style="text-align: center; color: #999; margin-top: 20px;">Start the conversation!</div>';
                window.lastMessageCount = 0;
            }
            return;
        }

        // Only update UI if there are new messages
        if (messages.length === window.lastMessageCount) {
            return;
        }
        
        window.lastMessageCount = messages.length;

        let html = '';
        messages.forEach(msg => {
            const isMe = msg.sender_id === window.currentUser.id;
            html += `
                <div style="display: flex; justify-content: ${isMe ? 'flex-end' : 'flex-start'};">
                    <div style="max-width: 70%; padding: 10px 15px; border-radius: 12px; background: ${isMe ? 'var(--primary)' : 'var(--bg-main)'}; color: ${isMe ? 'white' : 'var(--text-main)'}; font-size: 0.95rem; border: ${isMe ? 'none' : '1px solid var(--border)'};">
                        ${msg.content}
                    </div>
                </div>
            `;
        });
        container.innerHTML = html;
        container.scrollTop = container.scrollHeight;
    } catch (err) {
        console.error("Failed to load messages", err);
        const container = document.getElementById('active-chat-messages');
        if (container) {
            container.innerHTML = `<div style="text-align: center; color: #e74c3c; margin-top: 20px;">
                Error loading messages.<br>
                Please ensure you have <b>Restarted the Backend Server</b> (Ctrl+C then node server.js).
            </div>`;
        }
    }
}

window.handleSendMessage = async function(event) {
    event.preventDefault();
    if (!window.currentChatMatchId || !window.currentUser) return;

    const input = document.getElementById('active-chat-input');
    const content = input.value.trim();
    if (!content) return;

    try {
        input.disabled = true;
        const response = await authFetch(`${API_URL}/messages`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                senderId: window.currentUser.id,
                receiverId: window.currentChatMatchId,
                content: content
            })
        });
        
        if (!response.ok) {
            const data = await response.json();
            throw new Error(data.error || 'Failed to send message');
        }
        
        input.value = '';
        loadMessages();
    } catch (err) {
        console.error("Failed to send message", err);
        alert(err.message);
    } finally {
        input.disabled = false;
        input.focus();
    }
}

window.showNotifications = function() {
    if (!requireAuth()) return;
    hideAllSections();
    document.getElementById('notifications-view').style.display = 'block';
    const railNotif = document.getElementById('rail-notif');
    if (railNotif) railNotif.classList.add('active');
    loadFullNotifications();
}

function loadFullNotifications() {
    const list = document.getElementById('full-notifications-list');
    if (!list) return;
    
    const notes = [
        { text: 'Someone viewed your bio-data', time: '2 minutes ago', icon: 'ph-eye', desc: 'A potential match from London just viewed your full profile.' },
        { text: 'New mutual match found!', time: '1 hour ago', icon: 'ph-sparkle', desc: 'Congratulations! You and Sarah Ahmed have both liked each other.' },
        { text: 'Profile Verified', time: 'Yesterday', icon: 'ph-check-circle', desc: 'Your account has been successfully verified by our moderation team.' }
    ];

    let html = '';
    notes.forEach(n => {
        html += `
            <div style="display: flex; gap: 20px; padding: 20px; background: #fcf8f9; border-radius: 15px; border: 1px solid #eee;">
                <div style="background: white; width: 50px; height: 50px; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: var(--rose-gold); font-size: 1.5rem; box-shadow: var(--shadow);">
                    <i class="ph ${n.icon}"></i>
                </div>
                <div style="flex: 1;">
                    <div style="display: flex; justify-content: space-between; margin-bottom: 5px;">
                        <h4 style="color: #333;">${n.text}</h4>
                        <span style="font-size: 0.8rem; color: #999;">${n.time}</span>
                    </div>
                    <p style="color: #666; font-size: 0.95rem;">${n.desc}</p>
                </div>
            </div>
        `;
    });
    list.innerHTML = html;
}

window.showAssistedService = function() {
    if (!requireAuth()) return;
    hideAllSections();
    document.getElementById('assisted-view').style.display = 'block';
    const railAssisted = document.getElementById('rail-assisted');
    if (railAssisted) railAssisted.classList.add('active');
    loadMyConciergeRequests();
}

async function loadMyConciergeRequests() {
    const container = document.getElementById('my-concierge-requests');
    if (!container) return;
    try {
        const res = await authFetch(`${API_URL}/concierge/my`);
        const items = await res.json();
        if (!Array.isArray(items) || items.length === 0) {
            container.innerHTML = '';
            return;
        }
        container.innerHTML = `
            <h4 style="margin-bottom: 10px; font-size: 0.95rem; color: var(--text-main);">Your Submitted Requests</h4>
            <div style="display: flex; flex-direction: column; gap: 10px;">
                ${items.map(r => `
                    <div style="background: var(--surface); border: 1px solid var(--border); border-radius: 10px; padding: 12px 14px;">
                        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                            <span style="font-size: 0.78rem; font-weight: 700; text-transform: uppercase; color: var(--primary);">${r.status}</span>
                            <span style="font-size: 0.78rem; color: var(--text-muted);">${new Date(r.created_at).toLocaleDateString()}</span>
                        </div>
                        <div style="font-size: 0.9rem; color: var(--text-main);">${r.criteria}</div>
                        ${r.preferred_call_time ? `<div style="font-size: 0.8rem; color: var(--text-muted); margin-top: 4px;">Preferred call: ${r.preferred_call_time}</div>` : ''}
                    </div>
                `).join('')}
            </div>
        `;
    } catch (e) {
        console.error('Failed to load concierge requests', e);
    }
}

window.handleAssistedRequest = async function(event) {
    event.preventDefault();
    if (!requireAuth()) return;

    const criteria = document.getElementById('assisted-criteria')?.value.trim() || '';
    const contactPhone = document.getElementById('assisted-phone')?.value.trim() || '';
    const preferredCallTime = document.getElementById('assisted-call-time')?.value || '';
    if (!criteria) return alert('Please describe your criteria.');

    const btn = event.target.querySelector('button[type="submit"]');
    const originalText = btn ? btn.innerText : 'Submit Request';
    if (btn) {
        btn.innerText = 'Sending Request...';
        btn.disabled = true;
    }

    try {
        const res = await authFetch(`${API_URL}/concierge`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ criteria, preferredCallTime, contactPhone })
        });
        const data = await res.json();
        if (!res.ok || data.error) throw new Error(data.error || 'Failed to submit request');

        alert("Your matchmaking request has been saved! An expert will contact you within 48 hours.");
        event.target.reset();
        loadMyConciergeRequests();
    } catch (err) {
        alert(err.message);
    } finally {
        if (btn) {
            btn.innerText = originalText;
            btn.disabled = false;
        }
    }
}

window.showSettings = function() {
    if (!requireAuth()) return;
    hideAllSections();
    document.getElementById('settings-view').style.display = 'block';
    const railSettings = document.getElementById('rail-settings');
    if (railSettings) railSettings.classList.add('active');
    
    // Set initial values
    if (window.currentUser) {
        document.getElementById('setting-photo-private').checked = window.currentUser.photo_private || false;
    }
    loadBlockedUsers();
}

async function loadBlockedUsers() {
    const list = document.getElementById('blocked-users-list');
    if (!list) return;
    try {
        const res = await authFetch(`${API_URL}/blocks`);
        const blocked = await res.json();
        if (!Array.isArray(blocked) || blocked.length === 0) {
            list.innerHTML = '<div style="font-size: 0.9rem; color: var(--text-muted);">No blocked members.</div>';
            return;
        }
        list.innerHTML = blocked.map(u => `
            <div style="display: flex; justify-content: space-between; align-items: center; padding: 12px 14px; background: var(--bg-main); border: 1px solid var(--border); border-radius: 10px;">
                <div style="display: flex; align-items: center; gap: 12px;">
                    <img src="${resolveMediaUrl(u.photo_url)}" onerror="this.onerror=null; this.src='${DEFAULT_PHOTO}';" style="width: 38px; height: 38px; border-radius: 50%; object-fit: cover;">
                    <div>
                        <div style="font-weight: 600; font-size: 0.95rem;">${u.full_name}</div>
                        <div style="font-size: 0.8rem; color: var(--text-muted);">${u.location || ''}</div>
                    </div>
                </div>
                <button class="btn btn-secondary" style="padding: 6px 14px; font-size: 0.85rem;" onclick="unblockUser(${u.id})">Unblock</button>
            </div>
        `).join('');
    } catch (e) {
        console.error('Failed to load blocked users', e);
    }
}

window.unblockUser = async function(blockedId) {
    try {
        const res = await authFetch(`${API_URL}/block/${blockedId}`, { method: 'DELETE' });
        if (!res.ok) throw new Error('Failed to unblock user');
        loadBlockedUsers();
    } catch (err) {
        alert(err.message);
    }
};

window.togglePrivacy = async function(field, value) {
    if (!window.currentUser) return;
    window.currentUser[field] = value;
    localStorage.setItem('wude_user', JSON.stringify(window.currentUser));
    try {
        await authFetch(`${API_URL}/users/${window.currentUser.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ [field]: value })
        });
    } catch (e) {
        console.error('Failed to update privacy setting on server', e);
    }
    alert(`${field.replace('_', ' ')} updated successfully!`);
}

window.rejectLike = async function(profileId) {
    if (!window.currentUser) return;
    try {
        await authFetch(`${API_URL}/like`, {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ receiverId: profileId })
        });
        alert('Like rejected');
        // refresh likes view
        loadLikes('received');
    } catch (err) {
        console.error('Failed to reject like', err);
    }
};

window.handleDeleteAccount = async function() {
    if (!window.currentUser) return;
    const confirmed = confirm("Are you absolutely sure? This will permanently delete your profile, matches, and message history. This cannot be undone.");
    if (confirmed) {
        try {
            await authFetch(`${API_URL}/users/${window.currentUser.id}`, { method: 'DELETE' });
        } catch (e) {
            console.error('Delete account error:', e);
        }
        alert("Your account has been deleted. You have been logged out.");
        logout();
    }
};

window.handlePasswordChange = async function(event) {
    event.preventDefault();
    if (!window.currentUser) return alert("Please log in first.");
    const oldPassword = document.getElementById('set-old-pass').value;
    const newPassword = document.getElementById('set-new-pass').value;
    const btn = event.target.querySelector('button[type="submit"]');
    const originalText = btn ? btn.innerText : '';
    if (btn) {
        btn.innerText = 'Updating...';
        btn.disabled = true;
    }

    try {
        const res = await authFetch(`${API_URL}/users/${window.currentUser.id}/change-password`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ oldPassword, newPassword })
        });
        const data = await res.json();
        if (data.error) throw new Error(data.error);

        alert("✨ Password updated successfully!");
        event.target.reset();
    } catch (err) {
        alert("Failed to update password: " + err.message);
    } finally {
        if (btn) {
            btn.innerText = originalText;
            btn.disabled = false;
        }
    }
};

window.showLikes = function(type) {
    if (!requireAuth()) return;
    hideAllSections();
    document.getElementById('likes-view').style.display = 'block';
    const railLikes = document.getElementById('rail-likes');
    if (railLikes) railLikes.classList.add('active');
    
    // Active tab styling
    document.querySelectorAll('.chat-tab').forEach(btn => btn.classList.remove('active'));
    const activeTab = document.getElementById(`tab-${type}`);
    if (activeTab) activeTab.classList.add('active');

    loadLikes(type);
}

async function loadLikes(type) {
    const grid = document.getElementById('likes-grid');
    if (!grid) return;
    grid.innerHTML = '<div style="grid-column: 1/-1; padding: 60px; text-align: center; color: #999;">Loading your connections...</div>';

    try {
        const response = await authFetch(`${API_URL}/likes/${window.currentUser.id}?type=${type}`);
        const likes = await response.json();

        if (likes.length === 0) {
            grid.innerHTML = `<div style="grid-column: 1/-1; padding: 60px; text-align: center; color: #999;">No ${type.replace('_', ' ')} yet. Keep exploring!</div>`;
            return;
        }

        let html = '';
        likes.forEach((profile, index) => {
            if (profile.locked) {
                html += `
                    <div class="profile-card animate-up" style="animation-delay: ${index * 0.06}s;" onclick="openEliteModal()">
                        <div class="profile-card-media" style="height: 300px;">
                            <img src="${resolveMediaUrl(profile.photo_url)}" onerror="this.onerror=null; this.src=DEFAULT_PHOTO;" class="profile-img photo-blur" alt="Admirer">
                            <div class="card-badge elite"><i class="ph-fill ph-lock-key"></i> Elite Only</div>
                            <div class="profile-info">
                                <div class="profile-name">${profile.full_name}, ${profile.age}</div>
                                <div class="profile-meta"><i class="ph-fill ph-map-pin"></i> ${profile.location}</div>
                            </div>
                        </div>
                        <div class="card-actions-bar">
                            <button class="btn btn-primary btn-full" style="padding: 9px;" onclick="event.stopPropagation(); openEliteModal();"><i class="ph-fill ph-crown"></i> Unlock to See Who Liked You</button>
                        </div>
                    </div>
                `;
                return;
            }

            let actionButtons = '';
            if (type === 'mutual') {
                actionButtons = `<div class="card-actions-bar"><button class="btn btn-primary btn-full" style="padding: 9px;" onclick="event.stopPropagation(); showChat(); setTimeout(()=>openChatPanel(${profile.id}, '${profile.full_name.replace(/'/g,"\\'")}', '${(profile.photo_url || '').replace(/'/g,"\\'")}' || DEFAULT_PHOTO), 300);"><i class="ph ph-chat-circle"></i> Start Chat</button></div>`;
            } else if (type === 'received') {
                actionButtons = `
                    <div class="card-actions-bar" style="display: flex; gap: 10px;">
                        <button class="btn btn-primary" style="flex: 1; padding: 9px;" onclick="event.stopPropagation(); likeUser(${profile.id})">Like Back</button>
                        <button class="btn btn-danger-outline" style="flex: 1; padding: 9px;" onclick="event.stopPropagation(); rejectLike(${profile.id})">Decline</button>
                    </div>
                `;
            }
            
            html += `
                <div class="profile-card animate-up" style="animation-delay: ${index * 0.06}s;" onclick="openProfileModal(${profile.id})">
                    <div class="profile-card-media" style="height: 300px;">
                        <img src="${resolveMediaUrl(profile.photo_url)}" onerror="this.onerror=null; this.src=DEFAULT_PHOTO;" class="profile-img" alt="${profile.full_name}">
                        <div class="card-badge elite">
                            ${type === 'mutual' ? 'Matched' : 'Interested'}
                        </div>
                        <div class="profile-info">
                            <div class="profile-name">${profile.full_name}, ${profile.age}</div>
                            <div class="profile-meta"><i class="ph-fill ph-map-pin"></i> ${profile.location || 'Global'}</div>
                        </div>
                    </div>
                    ${actionButtons}
                </div>
            `;
        });
        grid.innerHTML = html;
    } catch (err) {
        console.error("Failed to load likes:", err);
        grid.innerHTML = '<div style="grid-column: 1/-1; padding: 60px; text-align: center; color: #999;">Failed to load connections.</div>';
    }
}

window.showToast = function(msg) {
    alert(msg);
}

window.showMyProfile = async function() {
    if (!window.currentUser) {
        alert("Please login to view your profile.");
        return;
    }

    hideAllSections();
    const feed = document.getElementById('feed');
    if (feed) feed.style.display = 'block';
    
    // Hide grid and filter, show profile
    const profileView = document.getElementById('profile-view');
    const filterBar = document.getElementById('filter-bar');
    const feedGrid = document.querySelector('.feed-grid');
    
    if (profileView) profileView.style.display = 'block';
    if (filterBar) filterBar.style.display = 'none';
    if (feedGrid) feedGrid.style.display = 'none';
    
    const railProfile = document.getElementById('rail-profile');
    if (railProfile) railProfile.classList.add('active');
    
    const container = document.getElementById('profile-container');
    container.innerHTML = '<div style="padding: 60px; text-align: center; color: #999;">Loading your bio-data...</div>';

    try {
        const response = await authFetch(`${API_URL}/profiles/${window.currentUser.id}`);
        const user = await response.json();
        
        if (user.error) {
            container.innerHTML = `<div style="padding: 40px; text-align: center;">${user.error}</div>`;
            return;
        }

        container.innerHTML = `
            <div class="profile-header-card" style="background: white; border-radius: 20px; overflow: hidden; border: 1px solid var(--border); margin-bottom: 30px;">
                <div style="height: 150px; background: linear-gradient(135deg, var(--primary), var(--rose-gold));"></div>
                <div style="padding: 0 30px 30px 30px; margin-top: -60px; text-align: center;">
                    <img src="${resolveMediaUrl(user.photo_url)}" onerror="this.onerror=null; this.src='${DEFAULT_PHOTO}';" style="width: 120px; height: 120px; border-radius: 50%; border: 5px solid white; object-fit: cover; box-shadow: 0 10px 20px rgba(0,0,0,0.1); margin-bottom: 15px;">
                    <h2 style="font-size: 2rem; margin-bottom: 5px;">${user.full_name}, ${user.age}</h2>
                    <p style="color: var(--primary); font-weight: 600;"><i class="ph ph-map-pin"></i> ${user.location}</p>
                    
                    <div style="display: flex; gap: 10px; justify-content: center; margin-top: 20px;">
                        <button class="btn btn-primary" onclick="editMyProfile()"><i class="ph ph-pencil-simple"></i> Edit Profile</button>
                        <button class="btn btn-secondary" onclick="showPhotoManager()"><i class="ph ph-camera"></i> Change Photo</button>
                    </div>
                </div>
            </div>

            <div class="glass-card" style="padding: 30px; margin-bottom: 30px;">
                <h3 style="margin-bottom: 20px; border-bottom: 1px solid var(--border); padding-bottom: 10px; color: var(--primary);">Personal Details</h3>
                <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 20px;">
                    <div><strong style="color: var(--text-muted);">Profession:</strong> ${user.profession || 'Not specified'}</div>
                    <div><strong style="color: var(--text-muted);">Education:</strong> ${user.education || 'Not specified'}</div>
                    <div><strong style="color: var(--text-muted);">Religion:</strong> ${user.religion_practice || 'Not specified'}</div>
                    <div><strong style="color: var(--text-muted);">Timeline:</strong> ${user.marriage_timeline || 'Not specified'}</div>
                    <div><strong style="color: var(--text-muted);">Height:</strong> ${user.height || 'Not specified'}</div>
                    <div><strong style="color: var(--text-muted);">Children:</strong> ${user.children_plans || 'Not specified'}</div>
                    <div><strong style="color: var(--text-muted);">Income:</strong> ${user.income || 'Not specified'}</div>
                    <div><strong style="color: var(--text-muted);">Marital Status:</strong> ${user.marital_status || 'Not specified'}</div>
                </div>
            </div>

            <div class="glass-card" style="padding: 30px;">
                <h3 style="margin-bottom: 15px; color: var(--primary);">My Bio</h3>
                <p style="line-height: 1.8; color: var(--text-main); font-size: 1.1rem;">${user.bio || 'No bio provided yet.'}</p>
            </div>
        `;
    } catch (err) {
        container.innerHTML = '<div style="padding: 40px; text-align: center;">Failed to load profile.</div>';
    }
}

window.editMyProfile = function() {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.style.display = 'flex';
    overlay.style.zIndex = '10001';
    
    overlay.innerHTML = `
        <div class="glass-card animate-up" style="max-width: 600px; width: 95%; max-height: 90vh; overflow-y: auto; padding: 30px;">
            <h2 style="font-family: 'Playfair Display', serif; margin-bottom: 25px; color: var(--primary);">Edit Profile Details</h2>
            
            <form id="full-edit-form">
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 15px; margin-bottom: 20px;">
                    <div class="form-group">
                        <label style="display: block; margin-bottom: 5px; color: var(--text-muted); font-size: 0.9rem;">Full Name</label>
                        <input type="text" name="full_name" value="${window.currentUser.full_name}" class="form-input" required>
                    </div>
                    <div class="form-group">
                        <label style="display: block; margin-bottom: 5px; color: var(--text-muted); font-size: 0.9rem;">Age</label>
                        <input type="number" name="age" value="${window.currentUser.age}" class="form-input" required>
                    </div>
                </div>
                
                <div class="form-group" style="margin-bottom: 20px;">
                    <label style="display: block; margin-bottom: 5px; color: var(--text-muted); font-size: 0.9rem;">Location</label>
                    <input type="text" name="location" value="${window.currentUser.location}" class="form-input" required>
                </div>

                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 15px; margin-bottom: 20px;">
                    <div class="form-group">
                        <label style="display: block; margin-bottom: 5px; color: var(--text-muted); font-size: 0.9rem;">Profession</label>
                        <input type="text" name="profession" value="${window.currentUser.profession || ''}" class="form-input">
                    </div>
                    <div class="form-group">
                        <label style="display: block; margin-bottom: 5px; color: var(--text-muted); font-size: 0.9rem;">Height</label>
                        <input type="text" name="height" value="${window.currentUser.height || ''}" class="form-input">
                    </div>
                </div>

                <div class="form-group" style="margin-bottom: 25px;">
                    <label style="display: block; margin-bottom: 5px; color: var(--text-muted); font-size: 0.9rem;">Bio</label>
                    <textarea name="bio" class="form-input" style="min-height: 120px; resize: vertical;">${window.currentUser.bio || ''}</textarea>
                </div>

                <div style="display: flex; gap: 15px;">
                    <button type="button" onclick="this.parentElement.parentElement.parentElement.remove()" class="btn btn-secondary" style="flex: 1;">Cancel</button>
                    <button type="submit" class="btn btn-primary" style="flex: 2; padding: 15px; font-size: 1.1rem;">Save All Changes</button>
                </div>
            </form>
        </div>
    `;

    document.body.appendChild(overlay);

    const editForm = overlay.querySelector('#full-edit-form');
    editForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const formData = new FormData(e.target);
        const updatedData = Object.fromEntries(formData.entries());
        
        try {
            const submitBtn = e.target.querySelector('button[type="submit"]');
            const originalText = submitBtn.innerHTML;
            submitBtn.innerHTML = '<i class="ph ph-spinner animate-spin"></i> Saving Profile...';
            submitBtn.disabled = true;

            const payload = { ...window.currentUser, ...updatedData };
            if (payload.age) payload.age = parseInt(payload.age);
            
            const response = await authFetch(`${API_URL}/users/${window.currentUser.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            
            const result = await response.json();
            if (result.error) throw new Error(result.error);
            
            window.currentUser = { ...result, token: window.currentUser.token };
            localStorage.setItem('wude_user', JSON.stringify(window.currentUser));
            overlay.remove();
            alert("✨ Profile updated successfully!");
            showMyProfile();
        } catch (err) {
            alert("Update failed: " + err.message);
            const submitBtn = e.target.querySelector('button[type="submit"]');
            if (submitBtn) {
                submitBtn.innerHTML = 'Save All Changes';
                submitBtn.disabled = false;
            }
        }
    });
};

window.openProfileModal = async function(id) {
    console.log('Attempting to open profile:', id);
    const modal = document.getElementById('profile-modal');
    const modalBody = document.getElementById('modal-body');
    if (!modal || !modalBody) return;

    modal.style.setProperty('display', 'flex', 'important');
    document.body.style.overflow = 'hidden';
    modalBody.innerHTML = '<div style="padding: 100px; text-align: center; color: #666;"><i class="ph ph-spinner animate-spin" style="font-size: 3rem;"></i><br><br>Loading Profile Details...</div>';

    try {
        const response = await authFetch(`${API_URL}/profiles/${id}`);
        if (!response.ok) {
            modalBody.innerHTML = `<div style="padding: 100px; text-align: center; color: red;"><h3>Server Error</h3><p>Could not fetch profile (Status: ${response.status})</p></div>`;
            return;
        }

        const user = await response.json();
        if (!user || user.error || Object.keys(user).length === 0) {
            modalBody.innerHTML = `<div style="padding: 100px; text-align: center; color: #dc2626;"><h3>Profile Not Found</h3><p>The requested profile could not be loaded.</p></div>`;
            return;
        }

        modalBody.innerHTML = `
            <div>
                <div style="width: 100%; height: 360px; background: var(--surface-soft); overflow: hidden;">
                    <img src="${resolveMediaUrl(user.photo_url)}" onerror="this.onerror=null; this.src='${DEFAULT_PHOTO}';" style="width: 100%; height: 100%; object-fit: cover;">
                </div>
                <div style="padding: 26px 28px 18px;">
                    <h2 style="font-size: 2rem; margin-bottom: 4px; color: var(--text-main);">${user.full_name}, ${user.age}</h2>
                    <p style="color: var(--primary); font-weight: 600; font-size: 1rem; margin-bottom: 22px; display: flex; align-items: center; gap: 6px;"><i class="ph-fill ph-map-pin"></i> ${user.location || 'Unknown'}</p>
                    
                    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 22px;">
                        <div style="background: var(--bg-main); padding: 14px; border-radius: 12px; border: 1px solid var(--border);">
                            <strong style="color: var(--text-muted); display: block; font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 4px;">Profession</strong>
                            <span style="color: var(--text-main); font-weight: 600;">${user.profession || 'Not specified'}</span>
                        </div>
                        <div style="background: var(--bg-main); padding: 14px; border-radius: 12px; border: 1px solid var(--border);">
                            <strong style="color: var(--text-muted); display: block; font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 4px;">Education</strong>
                            <span style="color: var(--text-main); font-weight: 600;">${user.education || 'Not specified'}</span>
                        </div>
                        <div style="background: var(--bg-main); padding: 14px; border-radius: 12px; border: 1px solid var(--border);">
                            <strong style="color: var(--text-muted); display: block; font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 4px;">Religion</strong>
                            <span style="color: var(--text-main); font-weight: 600;">${user.religion_practice || 'Not specified'}</span>
                        </div>
                        <div style="background: var(--bg-main); padding: 14px; border-radius: 12px; border: 1px solid var(--border);">
                            <strong style="color: var(--text-muted); display: block; font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 4px;">Marriage Timeline</strong>
                            <span style="color: var(--text-main); font-weight: 600;">${user.marriage_timeline || 'Not specified'}</span>
                        </div>
                    </div>

                    <div style="background: var(--bg-main); border: 1px solid var(--border); padding: 20px; border-radius: 14px;">
                        <h3 style="margin-bottom: 8px; color: var(--primary); font-size: 1.15rem;">About Me</h3>
                        <p style="color: var(--text-main); line-height: 1.7; font-size: 0.98rem;">${user.bio || 'No bio provided.'}</p>
                    </div>
                </div>
            </div>

            <div style="display: flex; gap: 12px; flex-wrap: wrap; background: var(--surface-soft); padding: 18px 28px; border-top: 1px solid var(--border);">
                <button class="btn btn-primary" onclick="likeUser(${user.id})" style="flex: 2; padding: 14px;"><i class="ph-fill ph-heart"></i> Like &amp; Connect</button>
                <button class="btn btn-primary" onclick="startDirectChatFromModal(${user.id}, '${(user.full_name || '').replace(/'/g,'\\\\\'')}', '${(user.photo_url || '').replace(/'/g,'\\\\\'')}')" style="flex: 1.4; padding: 14px; background: var(--success); box-shadow: none;"><i class="ph-fill ph-chat-circle"></i> Chat</button>
                <button class="btn btn-danger-outline" onclick="rejectLike(${user.id})" title="Decline" style="padding: 14px 18px;"><i class="ph-bold ph-x"></i></button>
            </div>
            <div style="display: flex; justify-content: flex-end; gap: 10px; padding: 10px 28px 16px; background: var(--surface-soft);">
                <button class="btn btn-secondary" onclick="reportUser(${user.id}, '${(user.full_name || '').replace(/'/g,'\\\\\'')}')" style="padding: 7px 14px; font-size: 0.85rem;"><i class="ph ph-flag"></i> Report</button>
                <button class="btn btn-danger-outline" onclick="blockUser(${user.id}, '${(user.full_name || '').replace(/'/g,'\\\\\'')}')" style="padding: 7px 14px; font-size: 0.85rem;"><i class="ph ph-prohibit"></i> Block</button>
            </div>
        `;
    } catch (err) {
        console.error('Modal Fetch Error:', err);
        modalBody.innerHTML = `<div style="padding: 100px; text-align: center; color: red;"><h3>Connection Error</h3><p>${err.message}</p></div>`;
    }
}

window.likeUser = async function(receiverId) {
    if (!window.currentUser) {
        alert("Please login to connect with members.");
        return;
    }
    
    try {
        const response = await authFetch(`${API_URL}/like`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ receiverId })
        });
        const data = await response.json();

        if (response.status === 402 || data.upgradeRequired) {
            closeModal();
            openEliteModal(data.error);
            return;
        }
        if (!response.ok || data.error) {
            throw new Error(data.error || 'Failed to send interest');
        }
        
        if (data.status === 'MATCHED') {
            alert("✨ IT'S A MATCH! You can now start a conversation.");
            closeModal();
        } else {
            alert("Interest sent! We'll let you know if they match back.");
            closeModal();
        }
    } catch (err) {
        console.error('Like failed:', err);
        alert("Failed to send interest. Please try again later.");
    }
}

window.closeModal = function() {
    document.body.style.overflow = 'auto';
    const modal = document.getElementById('profile-modal');
    if (modal) {
        modal.style.setProperty('display', 'none', 'important');
        console.log('Modal closed');
    }
}

window.startDirectChatFromModal = function(userId, userName, userPhoto) {
    window.closeModal();
    window.showChat();
    setTimeout(() => {
        window.openChatPanel(userId, userName, userPhoto || DEFAULT_PHOTO);
    }, 100);
}

window.blockUser = async function(userId, userName) {
    if (!requireAuth()) return;
    const confirmed = confirm(`Block ${userName || 'this member'}? They will no longer appear in your feed or be able to message you.`);
    if (!confirmed) return;

    try {
        const res = await authFetch(`${API_URL}/block`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ blockedId: userId })
        });
        const data = await res.json();
        if (!res.ok || data.error) throw new Error(data.error || 'Failed to block user');
        closeModal();
        alert(`${userName || 'Member'} has been blocked.`);
        loadProfiles();
    } catch (err) {
        alert(err.message);
    }
};

window.reportUser = async function(userId, userName) {
    if (!requireAuth()) return;
    const reason = prompt(`Why are you reporting ${userName || 'this member'}? (e.g., Fake profile, Harassment, Inappropriate content)`);
    if (!reason || !reason.trim()) return;
    const details = prompt('Optional: add any extra details for our moderation team:') || '';

    try {
        const res = await authFetch(`${API_URL}/report`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ reportedId: userId, reason: reason.trim(), details: details.trim() })
        });
        const data = await res.json();
        if (!res.ok || data.error) throw new Error(data.error || 'Failed to submit report');
        alert('Thank you. Your report has been submitted to our safety team.');
    } catch (err) {
        alert(err.message);
    }
};

window.openEliteModal = async function(notice = '') {
    if (!requireAuth()) return;
    const modal = document.getElementById('elite-modal');
    const body = document.getElementById('elite-modal-body');
    if (!modal || !body) return;

    modal.style.setProperty('display', 'flex', 'important');
    document.body.style.overflow = 'hidden';
    body.innerHTML = '<div style="text-align: center; padding: 30px; color: var(--text-muted);">Loading Elite plans...</div>';

    try {
        const res = await authFetch(`${API_URL}/plans`);
        const data = await res.json();
        const noticeHtml = notice
            ? `<div style="background: var(--rose-gold-light); color: var(--primary-hover); padding: 12px 14px; border-radius: 10px; margin-bottom: 16px; font-size: 0.9rem; font-weight: 500;">${notice}</div>`
            : '';

        const statusHtml = data.is_premium
            ? `<div style="background: #ECFDF5; color: var(--success); padding: 12px 14px; border-radius: 10px; margin-bottom: 16px; font-size: 0.92rem; font-weight: 600;"><i class="ph-fill ph-check-circle"></i> Your Wude Elite membership is active!</div>`
            : `<p style="font-size: 0.9rem; color: var(--text-muted); margin-bottom: 16px;">Free tier includes ${data.dailyLikesLimit} likes/day (${Math.max(0, data.dailyLikesLimit - data.dailyLikesUsed)} left today). Upgrade to unlock unlimited likes, see everyone who liked you, and get priority feed placement.</p>`;

        const plansHtml = (data.plans || []).map(plan => `
            <div class="elite-plan-card">
                <div>
                    <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 4px;">
                        <strong style="font-size: 1.05rem;">${plan.name}</strong>
                        ${plan.badge ? `<span style="background: var(--rose-gold-light); color: var(--primary-hover); font-size: 0.72rem; font-weight: 700; padding: 2px 8px; border-radius: 999px;">${plan.badge}</span>` : ''}
                    </div>
                    <div style="font-size: 0.85rem; color: var(--text-muted);">${plan.description}</div>
                </div>
                <div style="text-align: right; flex-shrink: 0;">
                    <div style="font-weight: 700; color: var(--primary); margin-bottom: 6px;">${plan.priceLabel}</div>
                    <button class="btn btn-primary" style="padding: 8px 14px; font-size: 0.86rem;" onclick="activateElitePlan('${plan.id}', ${Boolean(data.allowDevUpgrade)})">Choose</button>
                </div>
            </div>
        `).join('');

        body.innerHTML = noticeHtml + statusHtml + plansHtml;
    } catch (err) {
        body.innerHTML = `<div style="color: var(--danger); text-align: center; padding: 24px;">${err.message}</div>`;
    }
};

window.closeEliteModal = function() {
    document.body.style.overflow = 'auto';
    const modal = document.getElementById('elite-modal');
    if (modal) modal.style.setProperty('display', 'none', 'important');
};

window.activateElitePlan = async function(planId, allowDevUpgrade) {
    if (!allowDevUpgrade) {
        alert('In production, Elite subscriptions are processed via Google Play Billing inside the Android app.');
        return;
    }
    try {
        const res = await authFetch(`${API_URL}/subscriptions/verify`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ planId, provider: 'dev_test' })
        });
        const data = await res.json();
        if (!res.ok || data.error) throw new Error(data.error || 'Upgrade failed');

        window.currentUser = { ...data.user, token: window.currentUser.token };
        localStorage.setItem('wude_user', JSON.stringify(window.currentUser));
        closeEliteModal();
        refreshMembershipSummary();
        alert('Welcome to Wude Elite! Unlimited likes and Likes Received are now unlocked.');
    } catch (err) {
        alert(err.message);
    }
};

// --- PWA Registration & Install Prompt ---
let deferredInstallPrompt = null;

window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    const installBtn = document.getElementById('install-app-btn');
    if (installBtn && !isNativeApp) {
        installBtn.style.display = 'inline-flex';
    }
});

window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    const installBtn = document.getElementById('install-app-btn');
    if (installBtn) installBtn.style.display = 'none';
});

window.installPwaApp = async function() {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    const installBtn = document.getElementById('install-app-btn');
    if (installBtn) installBtn.style.display = 'none';
};

if (!isNativeApp && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('/sw.js').catch((err) => {
            console.warn('Service worker registration skipped:', err.message);
        });
    });
}
