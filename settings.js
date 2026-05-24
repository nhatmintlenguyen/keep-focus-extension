// Settings.js - Handle all settings functionality
globalThis.browser = globalThis.browser || globalThis.chrome;

// Default settings
const DEFAULT_SETTINGS = {
    focusTime: 25,
    shortBreak: 5,
    longBreak: 15,
    longBreakInterval: 4,
    autoStartFocus: false,
    autoStartBreaks: false,
    alarmSound: 'kitchen',
    volume: 50,
};

const focus_input = document.getElementById('focus-time');
const short_break = document.getElementById('short-break');
const long_break = document.getElementById('long-break');
const interval = document.getElementById('long-break-interval');
const auto_start_focus = document.getElementById('auto-start-focus');
const auto_start_break = document.getElementById('auto-start-breaks');
const volume = document.getElementById('volume');
const save_button = document.getElementById('save-settings');
const alarm_sound = document.getElementById('alarm-sound');

// Load settings when page loads
document.addEventListener('DOMContentLoaded', () => {
    loadSettings();

    focus_input.addEventListener('change', () => { save_button.textContent = "💾 Save Settings" });
    short_break.addEventListener('change', () => { save_button.textContent = "💾 Save Settings" });
    long_break.addEventListener('change', () => { save_button.textContent = "💾 Save Settings" });
    interval.addEventListener('change', () => { save_button.textContent = "💾 Save Settings" });
    volume.addEventListener('input', () => {
        save_button.textContent = "💾 Save Settings";
        update_volume_display(); // Update volume display when changed
    });
    alarm_sound.addEventListener('change', () => { save_button.textContent = "💾 Save Settings" });
});

function loadSettings() {
    browser.storage.local.get(['pomodoro_settings'], (result) => {
        const settings = result.pomodoro_settings || DEFAULT_SETTINGS;
        focus_input.value = settings.focusTime;
        short_break.value = settings.shortBreak;
        long_break.value = settings.longBreak;
        interval.value = settings.longBreakInterval;
        auto_start_focus.textContent = settings.autoStartFocus ? 'ON' : 'OFF';
        auto_start_break.textContent = settings.autoStartBreaks ? 'ON' : 'OFF';
        volume.value = settings.volume;
        alarm_sound.value = settings.alarmSound;

        update_volume_display(); // Update volume display on load
    });
}

auto_start_focus.addEventListener('click', () => {
    save_button.textContent = "💾 Save Settings";
    update_toggle_state('auto-start-focus');
});

auto_start_break.addEventListener('click', () => {
    save_button.textContent = "💾 Save Settings";
    update_toggle_state('auto-start-breaks');
});

function update_toggle_state(id) {
    const button = document.getElementById(id);
    button.textContent = button.textContent === 'ON' ? 'OFF' : 'ON';
}

save_button.addEventListener('click', () => {
    save_settings();
    browser.runtime.sendMessage({ action: 'update_settings' });
});

function save_settings() {
    const settings = {
        focusTime: parseInt(focus_input.value) || DEFAULT_SETTINGS.focusTime,
        shortBreak: parseInt(short_break.value) || DEFAULT_SETTINGS.shortBreak,
        longBreak: parseInt(long_break.value) || DEFAULT_SETTINGS.longBreak,
        longBreakInterval: parseInt(interval.value) || DEFAULT_SETTINGS.longBreakInterval,
        autoStartFocus: auto_start_focus.textContent === 'ON',
        autoStartBreaks: auto_start_break.textContent === 'ON',
        volume: parseInt(volume.value) || DEFAULT_SETTINGS.volume,
        alarmSound: alarm_sound.value || DEFAULT_SETTINGS.alarmSound,
    };

    browser.storage.local.set({ pomodoro_settings: settings }, () => {
        save_button.textContent = "✅ Settings Saved";
    });
}

function sound_test() {
    const alarmSound = alarm_sound.value;
    const audio = new Audio();
    audio.src = `sounds/${alarmSound}.mp3`; // Assuming sounds are stored in a 'sounds' folder
    audio.volume = volume.value / 100; // Set volume based on slider
    audio.play();
}

document.getElementById('test-sound').addEventListener('click', sound_test);

function update_volume_display() {
    const value = document.getElementById('volume-display');
    value.textContent = `${volume.value}%`; // Update the display with the current volume
}
