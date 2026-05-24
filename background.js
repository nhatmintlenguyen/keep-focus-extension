globalThis.browser = globalThis.browser || globalThis.chrome;

// Handle blocking sites logic /////////////////////////////////////////////////////////////////////////////////////////////////////////
const DEFAULT_BLOCKED_SITES = [
    "facebook.com",
    "youtube.com",
    "instagram.com",
    "x.com",
    "tiktok.com"
];

// Initialize default state when extension starts
browser.runtime.onInstalled.addListener(() => {
    browser.storage.local.set({
        blockedSites: DEFAULT_BLOCKED_SITES,
        is_blocking: false  // Default blocking state
    });
});

// 1. storage management functions-------------------------------------------------
async function add_site_to_storage(new_site) {
    const result = await browser.storage.local.get(['blockedSites']);
    let blocked_sites = result.blockedSites || DEFAULT_BLOCKED_SITES;

    if (!blocked_sites.includes(new_site)) {
        blocked_sites.push(new_site);
        await browser.storage.local.set({ blockedSites: blocked_sites });
        return { success: true }; // Site added successfully
    }
    else return { success: false }; // Site already exists
}

async function remove_site_from_storage(site_to_remove) {
    const result = await browser.storage.local.get([`blockedSites`]);
    let blocked_sites = result.blockedSites || DEFAULT_BLOCKED_SITES;

    if (blocked_sites.includes(site_to_remove)) {
        const index = blocked_sites.indexOf(site_to_remove);
        blocked_sites.splice(index, 1);
        await browser.storage.local.set({ blockedSites: blocked_sites });
        return { success: true }; // Site removed successfully
    }
    else return { success: false }; // Site not found
}

// 2. Rule management functions-------------------------------------------------
function create_blocking_rule(sites) {
    const rules = [];
    for (let i = 0; i < sites.length; i++) {
        const site = sites[i];
        const rule = {
            id: i + 1, //start from 1
            priority: 1,
            action: { type: "redirect", redirect: { extensionPath: "/blocked.html" } },
            condition: {
                urlFilter: `||${site}`,
                resourceTypes: ["main_frame"]
            }
        }
        rules.push(rule);
    }
    return rules;
}

async function update_active_rules(is_blocking) {
    // get blocked sites from local storage
    const result = await browser.storage.local.get([`blockedSites`]);
    const blockedSites = result.blockedSites || DEFAULT_BLOCKED_SITES;

    browser.declarativeNetRequest.getDynamicRules((existing_rules) => {
        const remove_rule_ids = [];
        for (let i = 0; i < existing_rules.length; i++) {
            remove_rule_ids.push(existing_rules[i].id);
        }
        // Remove all existing rules
        browser.declarativeNetRequest.updateDynamicRules(
            {
                removeRuleIds: remove_rule_ids
            },
            () => { // callback function after removing rules
                if (is_blocking) {
                    const new_rules = create_blocking_rule(blockedSites);
                    browser.declarativeNetRequest.updateDynamicRules(
                        {
                            addRules: new_rules
                        },
                        () => {
                            if (browser.runtime.lastError) {
                                console.error("Error adding rules:", browser.runtime.lastError);
                            }
                            else {
                                console.log("Blocking rules updated successfully:", new_rules);
                            }
                        }
                    )
                }
            }
        )
    });
}

// 3. Function to add new blocking sites-------------------------------------------------
async function add_blocking_site(new_site, blocking_status) {
    const storage_result = await add_site_to_storage(new_site);
    if (storage_result.success) {
        if (blocking_status) // if blocking is enabled
        {
            await update_active_rules(blocking_status);
        }
        return storage_result;
    }
    else return storage_result; // Site already exists
}

///////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////

// Handle pomodoro timer logic /////////////////////////////////////////////////////////////////////////////////////////////////////////
//timer state
let BG_STATE = {
    is_running: false,
    time_remain: 25 * 60, // 25 mins -> convert to seconds
    current_mode: 'focus',
    current_session: 1,
    interval_ID: null
};

let BG_SETTINGS = {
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
    browser.storage.local.get(['pomodoro_settings', 'timerState', 'session'], (result) => {
        BG_SETTINGS = result.pomodoro_settings || BG_SETTINGS;

        if (result.timerState) {
            BG_STATE = result.timerState;
        }
        else {
            BG_STATE.time_remain = BG_SETTINGS.focusTime * 60;
            BG_STATE.current_mode = 'focus';
        }

        // Load session data
        if (result.session) {
            const today = new Date().toLocaleDateString();
            if (result.session.date === today) {
                BG_STATE.current_session = result.session.session_count || 1;
            } else {
                BG_STATE.current_session = 1;
            }
        }

        if (BG_STATE.is_running) {
            updateBadgeTimer();
        }
    });
}

/*
* Flow chart: 
* POPUP.JS: 
* user click "start/pause" button -> trigger start/pause action to background
* BACKGROUND.JS: 
* went receive message from popup script, call BadgeTimerHandler to handler the timer, if it is running -> stop timer || if isnt running -> continue timer
* send response back to popup {is_running: true/false}
* popup can update UI based on is_running status
*/
async function BadgeTimerHandler() //handle timer in background script - main source of timer -> popup script just sync timer every second
{
    if (BG_STATE.is_running) {
        //pause timer
        clearInterval(BG_STATE.interval_ID);
        BG_STATE.is_running = false;
        updateBadgeTimer();
        saveTimerState();
    }
    else {
        // start/continue timer: 
        BG_STATE.is_running = true;

        // Auto-toggle blocking based on current mode when starting timer
        if (BG_STATE.current_mode === 'focus') {
            // Block sites during focus mode
            await browser.storage.local.set({ is_blocking: true });
            await update_active_rules(true);
        }
        else {
            // Unblock sites during break modes
            await browser.storage.local.set({ is_blocking: false });
            await update_active_rules(false);
        }

        browser.runtime.sendMessage({ action: 'updateBlockingStatus' });

        BG_STATE.interval_ID = setInterval(() => {
            BG_STATE.time_remain--;
            updateBadgeTimer();
            saveTimerState();

            //handle when finish a session: 
            if (BG_STATE.time_remain <= 0) {
                handle_background_timer_complete();
            }
        }, 1000);
    }
}

function updateBadgeTimer() {
    const minutes = Math.floor(BG_STATE.time_remain / 60);
    const seconds = BG_STATE.time_remain % 60;
    const text = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
    browser.action.setBadgeText({ text });
    if (BG_STATE.current_mode === 'focus') {
        browser.action.setBadgeBackgroundColor({ color: '#d87070ff' });
    }
    else {
        browser.action.setBadgeBackgroundColor({ color: '#70aed8ff' });
    }
}

async function handle_background_timer_complete() {
    clearInterval(BG_STATE.interval_ID);
    BG_STATE.is_running = false;
    saveSessionData();
    if (BG_STATE.current_mode === 'focus') {
        const isLongBreak = BG_STATE.current_session % BG_SETTINGS.longBreakInterval === 0;
        if (isLongBreak) {
            BG_STATE.current_mode = 'long_break';
            BG_STATE.time_remain = BG_SETTINGS.longBreak * 60;
        }
        else {
            BG_STATE.current_mode = 'short_break';
            BG_STATE.time_remain = BG_SETTINGS.shortBreak * 60;
        }

        // Unblock sites when entering break mode
        await browser.storage.local.set({ is_blocking: false });
        await update_active_rules(false);

        //handle auto start break
        if (BG_SETTINGS.autoStartBreaks) {
            setTimeout(() => { BadgeTimerHandler(); }, 500);
        }
    }
    else {
        BG_STATE.current_session++;
        saveSessionData();
        BG_STATE.current_mode = 'focus';
        BG_STATE.time_remain = BG_SETTINGS.focusTime * 60;

        // Block sites when entering focus mode
        await browser.storage.local.set({ is_blocking: true });
        await update_active_rules(true);

        //handle auto start focus
        if (BG_SETTINGS.autoStartFocus) {
            setTimeout(() => { BadgeTimerHandler(); }, 500);
        }
    }
    browser.runtime.sendMessage({ action: 'updateBlockingStatus' });
    saveTimerState();
    updateBadgeTimer();
}

function play_alarm() {

    const audio = new Audio(browser.runtime.getURL(`sounds/${BG_SETTINGS.alarmSound}.mp3`));

    audio.volume = BG_SETTINGS.volume / 100;

    audio.play();

}

function saveTimerState() {
    const bg_timerState = {
        is_running: BG_STATE.is_running,
        time_remain: BG_STATE.time_remain,
        current_mode: BG_STATE.current_mode,
        current_session: BG_STATE.current_session,
        interval_ID: null
    }
    browser.storage.local.set({ timerState: bg_timerState });
    return bg_timerState;
}

function saveSessionData() {
    const session_data = {
        session_count: BG_STATE.current_session,
        date: new Date().toLocaleDateString()
    }
    browser.storage.local.set({ session: session_data });
}

// 4. Message listener-------------------------------------------------
browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    (async () => {
        try {
            const blocking_status = await browser.storage.local.get(['is_blocking']);
            const current_blocking_status = blocking_status.is_blocking || false;

            if (message.action === 'add_site') {
                const result = await add_blocking_site(message.site, current_blocking_status);
                sendResponse(result);
            }
            else if (message.action === 'remove_site') {
                const remove_result = await remove_site_from_storage(message.site);
                if (remove_result.success === true && current_blocking_status) {
                    await update_active_rules(current_blocking_status);
                }
                sendResponse(remove_result);
            }
            else if (message.action === 'toggle_blocking') {
                const new_blocking_status = !current_blocking_status;
                await browser.storage.local.set({ is_blocking: new_blocking_status });
                await update_active_rules(new_blocking_status);
                sendResponse({ success: true, is_blocking: new_blocking_status });
            }
            else if (message.action === 'get_blocked_sites') {
                const result = await browser.storage.local.get(['blockedSites']);
                sendResponse({ blockedSites: result.blockedSites || DEFAULT_BLOCKED_SITES });
            }
            else if (message.action === 'get_blocking_status') {
                sendResponse({ success: true, is_blocking: current_blocking_status });
            }

            // timer handler: 
            else if (message.action === 'update_settings') {
                load_settings();
            }
            else if (message.action === 'start') {
                await BadgeTimerHandler();
                console.log(`background state: ${JSON.stringify(BG_STATE)}`);
                sendResponse({ timerStarted: true });
            }
            else if (message.action === 'pause') {
                await BadgeTimerHandler();
                console.log(`background state: ${JSON.stringify(BG_STATE)}`);
                sendResponse({ timerPaused: true });
            }
            else if (message.action === 'next') {
                await handle_background_timer_complete()
                sendResponse({ success: true });
            }
            else if (message.action === 'sync') {
                const bg_timerState = saveTimerState();
                sendResponse({ timerState: bg_timerState });
            }
        } catch (error) {
            sendResponse({ error: error.message });
        }
    })();

    return true; // Keep message port open
});

// Call this when background script starts
browser.runtime.onStartup.addListener(() => {
    load_settings();
});

browser.runtime.onInstalled.addListener(() => {
    load_settings();
});
