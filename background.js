// Handle blocking sites logic /////////////////////////////////////////////////////////////////////////////////////////////////////////
const DEFAULT_BLOCKED_SITES = [
    "facebook.com",
    "youtube.com",
    "instagram.com",
    "x.com",
    "tiktok.com"
]; 

// Initialize default state when extension starts
chrome.runtime.onInstalled.addListener(() => 
{
    chrome.storage.local.set({
        blockedSites: DEFAULT_BLOCKED_SITES,
        is_blocking: false  // Default blocking state
    });
}); 

// 1. storage management functions-------------------------------------------------
async function add_site_to_storage(new_site)
{
    const result = await chrome.storage.local.get(['blockedSites']);
    let blocked_sites = result.blockedSites || DEFAULT_BLOCKED_SITES; 

    if(!blocked_sites.includes(new_site))
    {
        blocked_sites.push(new_site);
        await chrome.storage.local.set({blockedSites: blocked_sites});
        return {success: true}; // Site added successfully
    }
    else return {success: false}; // Site already exists
}

async function remove_site_from_storage(site_to_remove)
{
    const result = await chrome.storage.local.get([`blockedSites`]);
    let blocked_sites = result.blockedSites || DEFAULT_BLOCKED_SITES;

    if(blocked_sites.includes(site_to_remove))
    {
        const index = blocked_sites.indexOf(site_to_remove); 
        blocked_sites.splice(index, 1); 
        await chrome.storage.local.set({blockedSites: blocked_sites});
        return {success: true}; // Site removed successfully
    }
    else return {success: false}; // Site not found
}

// 2. Rule management functions-------------------------------------------------
function create_blocking_rule(sites)
{
    const rules = [];
    for( let i = 0; i < sites.length; i++)
    {
        const site = sites[i]; 
        const rule = {
            id: i + 1, //start from 1
            priority: 1,
            action: {type: "redirect", redirect: {extensionPath: "/blocked.html"}},
            condition: {
                urlFilter: `||${site}`,
                resourceTypes: ["main_frame"]
            }
        }
        rules.push(rule);
    }
    return rules;
}

async function update_active_rules(is_blocking)
{
    // get blocked sites from local storage
    const result = await chrome.storage.local.get([`blockedSites`]); 
    const blockedSites = result.blockedSites || DEFAULT_BLOCKED_SITES;

    chrome.declarativeNetRequest.getDynamicRules( (existing_rules) => 
    {
        const remove_rule_ids = []; 
        for(let i = 0; i < existing_rules.length; i++)
        {
            remove_rule_ids.push(existing_rules[i].id);
        }
        // Remove all existing rules
        chrome.declarativeNetRequest.updateDynamicRules(
            {
                removeRuleIds: remove_rule_ids
            }, 
            () => { // callback function after removing rules
                if(is_blocking)
                {
                    const new_rules = create_blocking_rule(blockedSites);
                    chrome.declarativeNetRequest.updateDynamicRules(
                        {
                            addRules: new_rules
                        }, 
                        () => {
                            if (chrome.runtime.lastError)
                            {
                                console.error("Error adding rules:", chrome.runtime.lastError);
                            }
                            else
                            {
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
async function add_blocking_site(new_site, blocking_status)
{
    const storage_result = await add_site_to_storage(new_site);
    if(storage_result.success)
    {
        if(blocking_status) // if blocking is enabled
        {
            await update_active_rules(blocking_status);
        }
        return storage_result; 
    }
    else return storage_result; // Site already exists
}

///////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////

// Handle pomodoro timer logic /////////////////////////////////////////////////////////////////////////////////////////////////////////
let BACKGROUND_TIMER = {
    isRunning: false, 
    duration: 0, 
    mode: 'focus', 
    currentSession: 1, 
    intervalId: null
}; 

function startBackgroundTimer(state)
{
    BACKGROUND_TIMER.isRunning = true; 
    BACKGROUND_TIMER.duration = state.time_remain;
    BACKGROUND_TIMER.mode = state.current_mode;
    BACKGROUND_TIMER.currentSession = state.current_session;
    
    BACKGROUND_TIMER.intervalId = setInterval(() => 
    {
        BACKGROUND_TIMER.duration--; 
        updateBadgeTimer();
        if (BACKGROUND_TIMER.duration <= 0) 
        {
            clearInterval(BACKGROUND_TIMER.intervalId);
            BACKGROUND_TIMER.isRunning = false;
            handle_background_timer_complete(); 
        }
    }, 1000); // Update every second
}

function stopBackgroundTimer()
{
    clearInterval(BACKGROUND_TIMER.intervalId);
    BACKGROUND_TIMER.isRunning = false;
    chrome.action.setBadgeText({text: ''});
}

function updateBadgeTimer()
{
    const minutes = Math.floor(BACKGROUND_TIMER.duration / 60); 
    const seconds = BACKGROUND_TIMER.duration % 60; 
    const text = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;

    chrome.action.setBadgeText({text});
    chrome.action.setBadgeBackgroundColor({color: '#d87070ff'});
}

function handle_background_timer_complete()
{
    chrome.runtime.sendMessage(
        { action: 'timer_complete'}
    );
}

function getBackgroundTimerState()
{
    return {
        isRunning: BACKGROUND_TIMER.isRunning,
        duration: BACKGROUND_TIMER.duration,
        mode: BACKGROUND_TIMER.mode,
        session: BACKGROUND_TIMER.currentSession
    };
}

// 4. Message listener-------------------------------------------------
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    (async () => {
        try {
            const blocking_status = await chrome.storage.local.get(['is_blocking']);
            const current_blocking_status = blocking_status.is_blocking || false;
            
            if(message.action === 'add_site') {
                const result = await add_blocking_site(message.site, current_blocking_status);
                sendResponse(result);
            }
            else if(message.action === 'remove_site') {
                const remove_result = await remove_site_from_storage(message.site); 
                if(remove_result.success === true && current_blocking_status) {
                    await update_active_rules(current_blocking_status);
                }
                sendResponse(remove_result);
            }
            else if(message.action === 'toggle_blocking') {
                const new_blocking_status = !current_blocking_status; 
                await chrome.storage.local.set({is_blocking: new_blocking_status});
                await update_active_rules(new_blocking_status);
                sendResponse({success: true, is_blocking: new_blocking_status});
            }
            else if(message.action === 'get_blocked_sites') {
                const result = await chrome.storage.local.get(['blockedSites']);
                sendResponse({blockedSites: result.blockedSites || DEFAULT_BLOCKED_SITES});
            }
            else if(message.action === 'get_blocking_status') {
                sendResponse({success: true, is_blocking: current_blocking_status});
            }

            // timer handler: 
            else if(message.action === 'start')
            {
                startBackgroundTimer(message.BG_STATE);
                sendResponse({success: true});
            }
            else if(message.action === 'pause')
            {
                stopBackgroundTimer();
                sendResponse({success: true});
                updateBadgeTimer();
            }
            else if(message.action === 'next')
            {
                clearInterval(BACKGROUND_TIMER.intervalId); 
                if(BACKGROUND_TIMER.mode === 'focus')
                {
                    const isLongBreak = (message.BG_STATE.current_session % message.BG_SETTINGS.longBreakInterval === 0); 
                    if(isLongBreak)
                    {
                        BACKGROUND_TIMER.mode = 'long_break'; 
                        BACKGROUND_TIMER.duration = message.BG_SETTINGS.longBreak * 60; 
                    }
                    else
                    {
                        BACKGROUND_TIMER.mode = 'short_break'; 
                        BACKGROUND_TIMER.duration = message.BG_SETTINGS.shortBreak * 60; 
                    }
                }
                else
                {
                    BACKGROUND_TIMER.mode = 'focus'; 
                    BACKGROUND_TIMER.duration = message.BG_SETTINGS.focusTime * 60; 
                }
                updateBadgeTimer(); 
            }
            else if(message.action === 'sync')
            {
                const timerState = getBackgroundTimerState();
                sendResponse({success: true, timerState});
                // comment for fun
            }

        } catch (error) {
            sendResponse({error: error.message});
        }
    })();
    
    return true; // Keep message port open
});