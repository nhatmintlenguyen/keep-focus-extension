const toggle_button = document.getElementById('toggle'); 
const add_button = document.getElementById('add-website'); 
const show_button = document.getElementById('show-blocked'); 

// SHOW BUTTON handler-------------------------------------------------------------------------------------------------------
function loadBlockedSites() {
    chrome.runtime.sendMessage({ action: 'get_blocked_sites' }, (response) => {
        const ul = document.getElementById('blocked-sites-list');
        ul.innerHTML = ''; // Clear existing list items
        
        const sites = response.blockedSites || [];
        for( let site of sites) {
            const li = document.createElement('li');
            // Create a text node for the site
            const siteText = document.createElement('span');
            siteText.textContent = site;
            li.appendChild(siteText);
            // Create a remove button for each site
            const removeButton = document.createElement('button');
            removeButton.textContent = 'x';
            removeButton.addEventListener('click', () => 
            {
                chrome.runtime.sendMessage({action: 'remove_site', site: site}, (response) => 
                {
                    if(response.success) {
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

document.getElementById('show-blocked').addEventListener('click', () => 
{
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
toggle_button.addEventListener('click', () => 
{
    const is_blocking = chrome.storage.local.get(['is_blocking']);
    chrome.runtime.sendMessage({action: 'toggle_blocking'}, (response) => 
    {
        if(response.success) 
        {
            update_toggle_button(response.is_blocking);
        }
        else 
        {
            console.error("Error toggling blocking:", response.error);
        }
    });
}); 

function update_toggle_button(is_blocking)
{
    const button = document.getElementById('toggle'); 

    if(is_blocking)
    {
        button.textContent = 'UNBLOCK';
    }
    else
    {
        button.textContent = 'BLOCK';
    }
}

// Initialize the toggle button state when popup opens
function initialize_toggle_button()
{
    chrome.runtime.sendMessage({action: 'get_blocking_status'}, (response) => 
    {
        if(response && response.success)
        {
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
        chrome.runtime.sendMessage({action: 'add_site', site: site}, (response) => {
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
    chrome.tabs.create({ url: chrome.runtime.getURL('setting.html') });
});
// ---------------------------------------------------------------------------------------------------------------------

//timer state
let STATE = {
    is_running: false, 
    time_remain: 25*60, // 25 mins -> convert to seconds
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
    autoStartLongBreak: false,
    alarmSound: 'kitchen',
    volume: 50
};

function load_settings()
{
    chrome.storage.local.get(['pomodoro_settings', 'timer_state', 'session'], (result) => 
    {
        SETTINGS = result.pomodoro_settings || SETTINGS;
        if(result.timer_state) STATE = result.timer_state; 
        else
        {
            STATE.time_remain = SETTINGS.focusTime * 60;
            STATE.current_mode = 'focus';
        }
        //load session data and check for daily reset
        load_session_data(result.session);
        
        update_timer_display(); 
        console.log(STATE); 
        update_mode_display();
    });
}

const SP_button = document.getElementById('start-button'); //SP - start/pause button 
const next_button = document.getElementById('next-button'); 

SP_button.addEventListener('click', timer_handler);
next_button.addEventListener('click', handle_next_session); 

function timer_handler()
{
    chrome.storage.local.get(['is_blocking'], (result) => 
    {
        const is_blocking = result.is_blocking || false; 
        if(STATE.is_running)
        {
            // pause the timer: 
            if(STATE.current_mode === 'focus' && is_blocking ===  false)
            {
                toggle_button.click(); 
            }
            clearInterval(STATE.interval_ID); //clearInterval take the ID return from setInterval method
            STATE.is_running = false;
            notify_background_timer('pause');
            save_timer_state(); 
            update_SP_button(); 
        }
        else
        {
            STATE.is_running = true; 
            notify_background_timer('start');
            if(STATE.current_mode === 'focus' && is_blocking ===  false)
            {
                toggle_button.click(); 
            }
            else if((STATE.current_mode === 'short_break' || STATE.current_mode === 'long_break') && is_blocking === true)
            {
                toggle_button.click(); 
            }
            update_SP_button(); 
            STATE.interval_ID = setInterval(() => 
            {
                STATE.time_remain--; 
                update_timer_display(); 

                //handle when finish a session: 
                if(STATE.time_remain <= 0)
                {
                    handle_timer_complete();
                }
            }, 1000);
        }
    });
}

function handle_timer_complete()
{
    clearInterval(STATE.interval_ID); // Stop sync interval
    STATE.is_running = false; 
    play_alarm(); 
    notify_background_timer('complete');

    //handle session progress: 
    if(STATE.current_mode === 'focus')
    {
        STATE.current_session++;
        save_session_data(); // Save session count after increment
        
        // Check break is long/short
        if(STATE.current_session % SETTINGS.longBreakInterval === 0)
        {
            STATE.current_mode = 'long_break';
            STATE.time_remain = SETTINGS.longBreak * 60;
        }
        else
        {
            STATE.current_mode = 'short_break';
            STATE.time_remain = SETTINGS.shortBreak * 60;
        }

        if(SETTINGS.autoStartBreaks)
        {
            setTimeout(timer_handler, 500); // delay 0.5s before the timer start count down
        }
    }
    else 
    {
        // If complete the break session
        STATE.current_mode = 'focus';
        STATE.time_remain = SETTINGS.focusTime * 60;

        if(SETTINGS.autoStartFocus)
        {
            setTimeout(timer_handler, 500); // delay 0.5s before the timer start count down
        }
    }

    update_timer_display();
    update_mode_display();
    update_session_display();
    update_SP_button();

    //save state
    save_timer_state();
}

// Handles the "Next" button - skips the current focus/break session to the next session
function handle_next_session()
{
    if(STATE.is_running)
    {
        clearInterval(STATE.interval_ID); 
        STATE.is_running = false;
    }

    if(STATE.current_mode === 'focus')
    {
        // Skip to break (but don't increment session count since focus wasn't completed)
        const isLongBreak = (STATE.current_session % SETTINGS.longBreakInterval === 0);
        if(isLongBreak)
        {
            STATE.current_mode = 'long_break';
            STATE.time_remain = SETTINGS.longBreak * 60;
        }
        else 
        {
            STATE.current_mode = 'short_break';
            STATE.time_remain = SETTINGS.shortBreak * 60;
        }
    }
    else 
    {
        STATE.current_mode = 'focus';
        STATE.current_session++; 
        save_session_data(); 
        STATE.time_remain = SETTINGS.focusTime * 60;
    }

    // Notify background script, at this point, the timer state has been updated --> dont have to handle in the background
    notify_background_timer('next');

    update_timer_display(); 
    update_mode_display(); 
    update_SP_button(); 
    update_session_display(); 

    save_timer_state();
}

function update_timer_display()
{
    const minutes = Math.floor(STATE.time_remain / 60); 
    const second = STATE.time_remain % 60;
    document.getElementById('timer').textContent = `${minutes.toString().padStart(2, '0')}:${second.toString().padStart(2, '0')}`;
}

function update_mode_display()
{
    const display = document.getElementById('mode-text'); 
    if(STATE.current_mode === 'focus') display.textContent = 'Time to Focus';
    else if(STATE.current_mode === 'short_break') display.textContent = 'Time to take a short break';
    else if(STATE.current_mode === 'long_break') display.textContent = 'Time to take a long break';
}

function update_session_display()
{
    const sessionDisplay = document.getElementById('session-count');
    sessionDisplay.textContent = `#${STATE.current_session}`;
}
 
function load_session_data(session_data)
{
    const today = new Date().toDateString(); 
    
    if (session_data && session_data.date === today) {
        // Same day - load existing session count
        STATE.current_session = session_data.session_count || 1;
    } else {
        // New day or no existing data - reset session count to 1
        STATE.current_session = 1;
        save_session_data(); // Save the reset immediately
    }
    
    update_session_display(); // Update UI with loaded/reset session count
}

function save_session_data()
{
    const session_data = {
        date: new Date().toDateString(),
        session_count: STATE.current_session
    };
    chrome.storage.local.set({ session: session_data }, () => {
        console.log("Session data saved:", session_data);
    });
}

function save_timer_state()
{
    chrome.storage.local.set({timer_state: STATE}, () => 
    {
        console.log("Timer state saved:", STATE);
    });
}

function update_SP_button()
{
    if(STATE.is_running)
    {
        SP_button.textContent = 'Pause';
    }
    else
    {
        SP_button.textContent = 'Start';
    }
}

function play_alarm()
{
    const type = SETTINGS.alarmSound;
    const volume = SETTINGS.volume;

    // Play the alarm sound
    const audio = new Audio(`sounds/${type}.mp3`);
    audio.volume = volume / 100;
    audio.play();
}

function notify_background_timer(action)
{
    chrome.runtime.sendMessage(
    {
        action: action, 
        BG_STATE: STATE, 
        BG_SETTINGS: SETTINGS
    }); 
}

function sync_timer_state()
{
    chrome.runtime.sendMessage({action : 'sync'}, (response) => 
    {
        if(response.success)
        {
            STATE.current_mode = response.timerState.mode; 
            STATE.time_remain = response.timerState.duration; 
            STATE.is_running = response.timerState.isRunning; 
            STATE.current_session = response.timerState.session;
            
            // If background timer is running, start sync interval
            if(response.timerState.isRunning) {
                STATE.interval_ID = setInterval(() => {
                    syncWithBackgroundTimer();
                }, 1000);
            }
            
            update_SP_button();
            update_session_display();
            update_timer_display();
            update_mode_display();
        }
    }); 
}

function handle_background_timer_complete()
{
    chrome.runtime.onMessage.addEventListener((message, sender, sendResponse) => 
    {
        if(message.action === 'timer_complete')
        {
            play_alarm(); 
            if(true)
            {
                const dump = 1; 
            }
        }
    }); 
}

// Initialize when popup loads
document.addEventListener('DOMContentLoaded', () => 
{
    initialize_toggle_button();
    load_settings(); 
});
