globalThis.browser = globalThis.browser || globalThis.chrome;

const toggle_button = document.getElementById('toggle');
const add_button = document.getElementById('add-website');
const show_button = document.getElementById('show-blocked');

// SHOW BUTTON handler-------------------------------------------------------------------------------------------------------
function loadBlockedSites() {
    browser.runtime.sendMessage({ action: 'get_blocked_sites' }, (response) => {
        const ul = document.getElementById('blocked-sites-list');
        ul.innerHTML = ''; // Clear existing list items

        const sites = response.blockedSites || [];
        for (let site of sites) {
            const li = document.createElement('li');
            // Create a text node for the site
            const siteText = document.createElement('span');
            siteText.textContent = site;
            li.appendChild(siteText);
            // Create a remove button for each site
            const removeButton = document.createElement('button');
            removeButton.textContent = 'x';
            removeButton.addEventListener('click', () => {
                browser.runtime.sendMessage({ action: 'remove_site', site: site }, (response) => {
                    if (response.success) {
                        loadBlockedSites(); // Reload the list after removal
                    } else {
                        console.error("Error removing site:", response.error);
                    }
                });
            });
            li.appendChild(removeButton);
            ul.appendChild(li);
        }
    });
}

document.getElementById('show-blocked').addEventListener('click', () => {
    const container = document.getElementById('blocked-sites-container');
    if (container.style.display === 'none') {
        container.style.display = 'block';
        loadBlockedSites(); // Load sites when showing the list
    } else {
        container.style.display = 'none';
    }
})
//---------------------------------------------------------------------------------------------------------------------

// TOGGLE BUTTON handler-------------------------------------------------------------------------------------------------------
browser.runtime.onMessage.addListener((message, sender, response) => {
    if (message.action === 'updateBlockingStatus') {
        // Update the toggle button when blocking status changes automatically
        initialize_toggle_button();
    }
});

toggle_button.addEventListener('click', () => {
    const is_blocking = browser.storage.local.get(['is_blocking']);
    browser.runtime.sendMessage({ action: 'toggle_blocking' }, (response) => {
        if (response.success) {
            update_toggle_button(response.is_blocking);
        }
        else {
            console.error("Error toggling blocking:", response.error);
        }
    });
});

function update_toggle_button(is_blocking) {
    const button = document.getElementById('toggle');

    if (is_blocking) {
        button.textContent = 'UNBLOCK';
    }
    else {
        button.textContent = 'BLOCK';
    }
}

// Initialize the toggle button state when popup opens
function initialize_toggle_button() {
    browser.runtime.sendMessage({ action: 'get_blocking_status' }, (response) => {
        if (response && response.success) {
            update_toggle_button(response.is_blocking);
        }
    });
}

// ---------------------------------------------------------------------------------------------------------------------

// ADD BUTTON handler-------------------------------------------------------------------------------------------------------
add_button.addEventListener('click', () => {
    const input = document.getElementById('website-input');
    const site = input.value.trim();

    if (site) {
        // Send message to background script to add the site
        browser.runtime.sendMessage({ action: 'add_site', site: site }, (response) => {
            if (response.success) {
                // Clear the input field
                input.value = '';

                // If the blocked sites list is visible, reload it
                const container = document.getElementById('blocked-sites-container');
                if (container.style.display !== 'none') {
                    loadBlockedSites();
                }

                console.log(`Site "${site}" added successfully`);
            } else {
                console.log(`Site "${site}" already exists in the blocked list`);
                // Optional: Show error message to user
                alert(`Site "${site}" is already in the blocked list`);
            }
        });
    } else {
        alert('Please enter a website URL');
    }
});

// Allow pressing Enter in the input field to add site
document.getElementById('website-input').addEventListener('keypress', (event) => {
    if (event.key === 'Enter') {
        add_button.click(); // Trigger the add button click
    }
});
//----------------------------------------------------------------------------------------------------------------------

// SETTINGS BUTTON handler-------------------------------------------------------------------------------------------------------
const settings_button = document.getElementById('settings-button');
settings_button.addEventListener('click', () => {
    browser.tabs.create({ url: browser.runtime.getURL('setting.html') });
});
// ---------------------------------------------------------------------------------------------------------------------

//timer state
let STATE = {
    is_running: false,
    time_remain: 25 * 60, // 25 mins -> convert to seconds
    current_mode: 'focus',
    current_session: 1,
    interval_ID: null
};

let SETTINGS = {
    focusTime: 25,
    shortBreak: 5,
    longBreak: 15,
    longBreakInterval: 4,
    autoStartFocus: false,
    autoStartBreaks: false,
    alarmSound: 'kitchen',
    volume: 50
};

function load_settings() {
    browser.storage.local.get(['pomodoro_settings', 'session'], (result) => {
        SETTINGS = result.pomodoro_settings || SETTINGS;
        update_session_data(result.session);
    });
}

function update_session_data(session_data) {
    const today = new Date().toDateString();
    if (session_data && session_data.date === today) {
        STATE.current_session = session_data.session_count || 1;
    }
    else {
        STATE.current_session = 1;
    }
    update_session_display();
}

const SP_button = document.getElementById('start-button'); //SP - start/pause button 
const next_button = document.getElementById('next-button');

SP_button.addEventListener('click', timer_handler);
next_button.addEventListener('click', handle_next_session);

let syncInterval = null;

function startSync() {
    if (syncInterval) clearInterval(syncInterval);
    syncInterval = setInterval(sync_timer, 1000);
}

function stopSync() {
    if (syncInterval) {
        clearInterval(syncInterval);
        syncInterval = null;
    }
}

function sync_timer() {
    browser.runtime.sendMessage({ action: 'sync' }, (response) => {
        if (response.timerState) {
            STATE = response.timerState;
            update_timer_display();
            update_mode_display();
            update_session_display();
            update_SP_button();

            // Update blocking status when syncing
            initialize_toggle_button();

            if (STATE.is_running) {
                startSync();
            } else {
                stopSync();
            }
        }
    });
}

function timer_handler() {
    const action = STATE.is_running ? 'pause' : 'start';
    browser.runtime.sendMessage({ action: action }, (response) => {
        if (response.timerStarted || response.timerPaused) {
            sync_timer();
            console.log(`popup state: ${JSON.stringify(STATE)}`);
        }
    });
}

function handle_next_session() {
    browser.runtime.sendMessage({ action: 'next' }, (response) => {
        if (response.success) {
            sync_timer();
        }
    });
}

function update_timer_display() {
    const minutes = Math.floor(STATE.time_remain / 60);
    const second = STATE.time_remain % 60;
    document.getElementById('timer').textContent = `${minutes.toString().padStart(2, '0')}:${second.toString().padStart(2, '0')}`;
}

function update_mode_display() {
    const display = document.getElementById('mode-text');
    if (STATE.current_mode === 'focus') display.textContent = 'Time to Focus';
    else if (STATE.current_mode === 'short_break') display.textContent = 'Time to take a short break';
    else if (STATE.current_mode === 'long_break') display.textContent = 'Time to take a long break';
}

function update_session_display() {
    const sessionDisplay = document.getElementById('session-count');
    sessionDisplay.textContent = `#${STATE.current_session}`;
}

function update_SP_button() {
    if (STATE.is_running)
        SP_button.textContent = 'Pause';
    else
        SP_button.textContent = 'Start';
}

// Initialize when popup loads
document.addEventListener('DOMContentLoaded', () => {
    initialize_toggle_button();
    load_settings();
    sync_timer();
});

// Listen for storage changes to update settings
browser.storage.onChanged.addListener((changes) => {
    if (changes.pomodoro_settings) {
        SETTINGS = changes.pomodoro_settings.newValue || SETTINGS;
    }
    if (changes.session) {
        update_session_data(changes.session.newValue);
    }
});
