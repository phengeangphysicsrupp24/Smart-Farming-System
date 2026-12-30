"use strict";

// ==========================================
// AGROPULSE - SMART FARMING DASHBOARD
// ==========================================

const API_BASE = "https://smart-farming-system-0xp2.onrender.com";

const $ = (id) => document.getElementById(id);

const state = {
    simulation: true,
    connected: false,
    interval: 3,
    mode: "auto",
    pumpOn: false,
    threshold: 35,
    latest: null,
    history: [],
    alerts: [],
    lastIrrigated: null,
    pumpCycles: 0,
    previousPump: false,
    realtimeChart: null,
    historicalChart: null,
    series: "all",
    historyRange: "24h"
};

// ==========================================
// 1. UTILITIES
// ==========================================

function now() {
    return new Date();
}

function timestamp() {
    return now().toLocaleTimeString();
}

function setText(id, value) {
    const el = $(id);
    if (el) el.textContent = value;
}

function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
}

function showToast(message) {
    const container = $("toastContainer");
    if (!container) return;

    const toast = document.createElement("div");
    toast.className = "toast";
    toast.textContent = message;

    container.appendChild(toast);

    setTimeout(() => toast.remove(), 4000);
}

// ==========================================
// 2. DATE AND TIME
// ==========================================

function updateClock() {
    const d = now();

    setText(
        "liveDate",
        d.toLocaleDateString("en-US", {
            weekday: "short",
            month: "short",
            day: "2-digit",
            year: "numeric"
        })
    );

    setText(
        "liveTime",
        d.toLocaleTimeString()
    );
}

setInterval(updateClock, 1000);
updateClock();

// ==========================================
// 3. ALERT SYSTEM
// ==========================================

function addAlert(message, type = "warning") {
    state.alerts.unshift({
        message,
        type,
        time: timestamp()
    });

    state.alerts = state.alerts.slice(0, 30);

    renderAlerts();
}

function renderAlerts() {
    const list = $("alertsList");
    if (!list) return;

    list.innerHTML = "";

    if (state.alerts.length === 0) {
        const li = document.createElement("li");
        li.className = "alert-empty";
        li.textContent = "No active alerts.";
        list.appendChild(li);
    } else {
        state.alerts.forEach(alert => {
            const li = document.createElement("li");
            li.className = `alert-item alert-${alert.type}`;

            const message = document.createElement("span");
            message.textContent = alert.message;

            const time = document.createElement("small");
            time.textContent = alert.time;

            li.append(message, time);
            list.appendChild(li);
        });
    }

    const count = state.alerts.length;

    ["sidebarAlertBadge", "bellBadge"].forEach(id => {
        const el = $(id);
        if (!el) return;

        el.textContent = count;
        el.classList.toggle("hidden", count === 0);
    });
}

// ==========================================
// 4. SENSOR STATUS
// ==========================================

function setStatus(id, text, type) {
    const el = $(id);
    if (!el) return;

    el.className = `status-badge status-${type}`;

    const dot = document.createElement("span");
    dot.className = "dot";

    el.replaceChildren(dot, document.createTextNode(text));
}

function updateSensorCard(data) {
    const temp = Number(data.temperature);
    const humidity = Number(data.humidity);
    const soil = Number(data.soil_moisture);
    const light = Number(data.light_lux);
    const water = Number(data.water_level);

    setText("tempVal", temp.toFixed(1));
    setText("humVal", humidity.toFixed(1));
    setText("soilVal", soil.toFixed(1));
    setText("lightVal", Math.round(light));
    setText("waterVal", water.toFixed(1));

    $("tempBar").style.width = `${clamp(temp / 50 * 100, 0, 100)}%`;
    $("humBar").style.width = `${clamp(humidity, 0, 100)}%`;
    $("soilBar").style.width = `${clamp(soil, 0, 100)}%`;
    $("lightBar").style.width = `${clamp(light / 2000 * 100, 0, 100)}%`;
    $("waterBar").style.width = `${clamp(water, 0, 100)}%`;

    setStatus(
        "tempStatus",
        temp >= 18 && temp <= 30 ? "Optimal" : "Warning",
        temp >= 18 && temp <= 30 ? "optimal" : "warning"
    );

    setStatus(
        "humStatus",
        humidity >= 45 && humidity <= 75 ? "Optimal" : "Warning",
        humidity >= 45 && humidity <= 75 ? "optimal" : "warning"
    );

    setStatus(
        "soilStatus",
        soil < state.threshold ? "Dry" : "Optimal",
        soil < state.threshold ? "warning" : "optimal"
    );

    setStatus(
        "lightStatus",
        light >= 400 && light <= 1800 ? "Optimal" : "Check",
        light >= 400 && light <= 1800 ? "optimal" : "warning"
    );

    setStatus(
        "waterStatus",
        water < 20 ? "Low" : "Sufficient",
        water < 20 ? "warning" : "optimal"
    );

    setText("soilCardThreshold", `${state.threshold}%`);

    setText("tempTrend", "Live");
    setText("humTrend", "Live");
    setText("soilTrend", soil < state.threshold ? "Dry soil" : "Balanced");
    setText("lightTrend", light > 1800 ? "High" : "Daylight");
    setText("waterTrend", water < 20 ? "Low reserve" : "Sufficient");

    if (water < 15) {
        addAlert("Water tank level is critically low.", "danger");
    }

    if (soil < state.threshold) {
        addAlert("Soil moisture is below the selected threshold.", "warning");
    }

    setText("waterSafetyVal", water < 20 ? "LOW WATER" : "OK (> 20%)");
    setText("sysLastSync", timestamp());
}

// ==========================================
// 5. PUMP DISPLAY
// ==========================================

function updatePumpDisplay() {
    setText("pumpStateLabel", state.pumpOn ? "ON" : "OFF");

    setText(
        "pumpReasonText",
        state.pumpOn
            ? "Pump is currently ON."
            : "Pump is currently OFF."
    );

    const button = $("pumpToggleBtn");

    if (button) {
        button.textContent = state.pumpOn
            ? "Turn Pump OFF"
            : "Turn Pump ON";

        button.className = state.pumpOn
            ? "btn btn-pump-on"
            : "btn btn-pump-off";
    }

    setText("thresholdDisplay", state.threshold);
    setText("soilCardThreshold", `${state.threshold}%`);

    const modeBadge = $("irrigationModeBadge");

    if (modeBadge) {
        modeBadge.textContent = state.mode.toUpperCase() + " MODE";
        modeBadge.className =
            `mode-pill mode-${state.mode}`;
    }

    $("modeAutoBtn")?.classList.toggle(
        "active",
        state.mode === "auto"
    );

    $("modeManualBtn")?.classList.toggle(
        "active",
        state.mode === "manual"
    );

    setText(
        "modeHint",
        state.mode === "auto"
            ? "Automatic mode controls the pump based on soil moisture."
            : "Manual mode lets you test the pump control in simulation."
    );

    $("pumpSpinRing")?.classList.toggle(
        "pump-running",
        state.pumpOn
    );
}

function applyAutomaticPump(data) {
    if (state.mode !== "auto") return;

    if (data.water_level < 15) {
        state.pumpOn = false;
    } else if (data.soil_moisture < state.threshold) {
        state.pumpOn = true;
    } else if (data.soil_moisture >= state.threshold + 6) {
        state.pumpOn = false;
    }
}

// ==========================================
// 6. SIMULATION DATA
// ==========================================

function generateSample() {
    const data = {
        device_id: "simulation-node-01",
        temperature: 25 + Math.random() * 4,
        humidity: 55 + Math.random() * 15,
        soil_moisture: 35 + Math.random() * 20,
        light_lux: Math.round(700 + Math.random() * 900),
        water_level: 70 + Math.random() * 20,
        pump_state: state.pumpOn,
        rssi: -58,
        timestamp: Date.now()
    };

    return data;
}

function simulateReading() {
    const data = generateSample();

    applyAutomaticPump(data);

    data.pump_state = state.pumpOn;

    processReading(data, "Simulation");
}

// ==========================================
// 7. PROCESS SENSOR DATA
// ==========================================

function processReading(data, source = "Backend") {
    state.latest = data;

    updateSensorCard(data);

    if (state.pumpOn !== state.previousPump) {
        if (state.pumpOn) {
            state.pumpCycles++;
            state.lastIrrigated = now();
            addAlert("Pump switched ON.", "success");
        } else {
            addAlert("Pump switched OFF.", "info");
        }

        state.previousPump = state.pumpOn;
    }

    setText("pumpCyclesVal", state.pumpCycles);

    setText(
        "lastIrrigatedVal",
        state.lastIrrigated
            ? state.lastIrrigated.toLocaleTimeString()
            : "Never"
    );

    updatePumpDisplay();

    const record = {
        ...data,
        source,
        displayTime: timestamp()
    };

    state.history.push(record);
    state.history = state.history.slice(-100);

    renderHistory();
    updateCharts(record);

    setText("sysSensorsStatus", "5 / 5 Data Fields");
    setText("sysProtocolLabel", "HTTP REST API");

    if (source === "Backend") {
        setText("sysWifiStatus", "Backend Connected");
    } else {
        setText("sysWifiStatus", "Simulation Mode");
    }
}

// ==========================================
// 8. BACKEND CONNECTION
// ==========================================

async function apiGet(path) {
    const response = await fetch(API_BASE + path);

    if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
    }

    return response.json();
}

async function connectBackend() {
    try {
        const health = await apiGet("/api/health");

        if (!health.ok) {
            throw new Error("Backend unavailable");
        }

        state.connected = true;

        setText("headerConnText", "Backend Connected");
        setText("sidebarEspStatus", "Backend Online");

        $("headerConnPill")?.classList.add("conn-online");
        $("headerConnPill")?.classList.remove("conn-offline");

        $("sidebarEspDot")?.classList.add("pulse-dot");

        const result = await apiGet("/api/sensors");

        if (result.latest) {
            state.history = (result.history || []).map(item => ({
                ...item,
                source: "Backend",
                displayTime: new Date(item.timestamp).toLocaleTimeString()
            }));

            state.pumpOn = Boolean(result.pump?.pump_on);
            state.mode = result.pump?.mode || "auto";
            state.threshold = result.pump?.soil_threshold || 35;

            processReading(result.latest, "Backend");
        }

        if (result.pump) {
            state.pumpOn = Boolean(result.pump.pump_on);
            state.mode = result.pump.mode || "auto";
            state.threshold = result.pump.soil_threshold || 35;
            updatePumpDisplay();
        }

        renderHistory();

        showToast("Backend connected successfully.");

    } catch (error) {
        state.connected = false;

        setText("headerConnText", "Backend Offline");
        setText("sidebarEspStatus", "Not Connected");

        $("headerConnPill")?.classList.remove("conn-online");
        $("headerConnPill")?.classList.add("conn-offline");

        addAlert("Cannot connect to Backend: " + error.message, "danger");
    }
}

async function refreshBackend() {
    if (!state.connected) {
        await connectBackend();
        return;
    }

    try {
        const result = await apiGet("/api/sensors");

        if (result.latest) {
            state.pumpOn = Boolean(result.pump?.pump_on);
            state.mode = result.pump?.mode || state.mode;
            state.threshold = result.pump?.soil_threshold || state.threshold;

            processReading(result.latest, "Backend");
        }

    } catch (error) {
        state.connected = false;
        setText("headerConnText", "Backend Offline");
    }
}

// ==========================================
// 9. CHARTS
// ==========================================

function initCharts() {
    if (typeof Chart === "undefined") {
        addAlert("Chart.js could not be loaded.", "danger");
        return;
    }

    const realtimeCanvas = $("realtimeChart");
    const historicalCanvas = $("historicalChart");

    if (!realtimeCanvas || !historicalCanvas) return;

    state.realtimeChart = new Chart(realtimeCanvas, {
        type: "line",
        data: {
            labels: [],
            datasets: [
                {
                    label: "Temperature (°C)",
                    data: [],
                    borderColor: "#ef6c52",
                    tension: 0.35
                },
                {
                    label: "Humidity (%)",
                    data: [],
                    borderColor: "#2596be",
                    tension: 0.35
                },
                {
                    label: "Soil Moisture (%)",
                    data: [],
                    borderColor: "#32965c",
                    tension: 0.35
                },
                {
                    label: "Water Level (%)",
                    data: [],
                    borderColor: "#8066cc",
                    tension: 0.35
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: false
        }
    });

    state.historicalChart = new Chart(historicalCanvas, {
        type: "line",
        data: {
            labels: [],
            datasets: [
                {
                    label: "Soil Moisture (%)",
                    data: [],
                    borderColor: "#32965c",
                    tension: 0.35
                },
                {
                    label: "Light (Lux)",
                    data: [],
                    borderColor: "#e9a23b",
                    tension: 0.35
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: false
        }
    });
}

function updateCharts(data) {
    if (!state.realtimeChart || !state.historicalChart) return;

    const chart = state.realtimeChart;

    chart.data.labels.push(timestamp());

    chart.data.datasets[0].data.push(data.temperature);
    chart.data.datasets[1].data.push(data.humidity);
    chart.data.datasets[2].data.push(data.soil_moisture);
    chart.data.datasets[3].data.push(data.water_level);

    while (chart.data.labels.length > 20) {
        chart.data.labels.shift();

        chart.data.datasets.forEach(dataset => {
            dataset.data.shift();
        });
    }

    chart.update("none");

    updateHistoricalChart();
}

function updateHistoricalChart() {
    const chart = state.historicalChart;
    if (!chart) return;

    let limit = 100;

    if (state.historyRange === "6h") limit = 30;
    if (state.historyRange === "12h") limit = 60;

    const records = state.history.slice(-limit);

    chart.data.labels = records.map(
        item => new Date(item.timestamp).toLocaleTimeString()
    );

    chart.data.datasets[0].data = records.map(
        item => item.soil_moisture
    );

    chart.data.datasets[1].data = records.map(
        item => item.light_lux
    );

    chart.update("none");
}

// ==========================================
// 10. SENSOR HISTORY TABLE
// ==========================================

function renderHistory() {
    const body = $("historyTableBody");
    if (!body) return;

    body.innerHTML = "";

    let records = [...state.history].reverse();

    const filter = $("historyFilterSelect")?.value || "all";

    if (filter === "pumpOn") {
        records = records.filter(item => item.pump_state);
    }

    if (filter === "lowSoil") {
        records = records.filter(
            item => item.soil_moisture < state.threshold
        );
    }

    records.slice(0, 50).forEach(item => {
        const row = document.createElement("tr");

        const values = [
            new Date(item.timestamp).toLocaleString(),
            Number(item.temperature).toFixed(1),
            Number(item.humidity).toFixed(1),
            Number(item.soil_moisture).toFixed(1),
            Math.round(item.light_lux),
            Number(item.water_level).toFixed(1),
            item.pump_state ? "ON" : "OFF",
            item.source || "Backend"
        ];

        values.forEach(value => {
            const cell = document.createElement("td");
            cell.textContent = value;
            row.appendChild(cell);
        });

        body.appendChild(row);
    });
}

// ==========================================
// 11. CSV EXPORT
// ==========================================

function exportCSV() {
    if (state.history.length === 0) {
        showToast("No history data available.");
        return;
    }

    const headers = [
        "Timestamp",
        "Temperature",
        "Humidity",
        "Soil Moisture",
        "Light Lux",
        "Water Level",
        "Pump State",
        "Source"
    ];

    const rows = state.history.map(item => [
        new Date(item.timestamp).toISOString(),
        item.temperature,
        item.humidity,
        item.soil_moisture,
        item.light_lux,
        item.water_level,
        item.pump_state,
        item.source
    ]);

    const csv = [
        headers.join(","),
        ...rows.map(row => row.join(","))
    ].join("\n");

    const blob = new Blob([csv], {
        type: "text/csv;charset=utf-8;"
    });

    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");
    link.href = url;
    link.download = "AgroPulse_Sensor_History.csv";
    link.click();

    URL.revokeObjectURL(url);
}

// ==========================================
// 12. NAVIGATION
// ==========================================

function initNavigation() {
    document.querySelectorAll(".nav-item").forEach(button => {
        button.addEventListener("click", () => {
            document.querySelectorAll(".nav-item").forEach(item => {
                item.classList.remove("active");
            });

            button.classList.add("active");

            const section = button.dataset.section;

            document.querySelectorAll(".dashboard-section").forEach(item => {
                item.classList.remove("section-active");
            });

            const target = $("sec-" + section);

            if (target) {
                target.classList.add("section-active");
                target.scrollIntoView({
                    behavior: "smooth",
                    block: "start"
                });
            }

            closeSidebar();
        });
    });

    $("bellBtn")?.addEventListener("click", () => {
        $("sec-alerts")?.scrollIntoView({ behavior: "smooth" });
    });

    $("openSidebarBtn")?.addEventListener("click", openSidebar);
    $("closeSidebarBtn")?.addEventListener("click", closeSidebar);
    $("sidebarBackdrop")?.addEventListener("click", closeSidebar);
}

function openSidebar() {
    $("sidebar")?.classList.add("sidebar-open");
    $("sidebarBackdrop")?.classList.remove("hidden");
}

function closeSidebar() {
    $("sidebar")?.classList.remove("sidebar-open");
    $("sidebarBackdrop")?.classList.add("hidden");
}

// ==========================================
// 13. EVENT LISTENERS
// ==========================================

function initEvents() {

    // Simulation toggle
    $("liveStreamToggle")?.addEventListener("change", event => {
        state.simulation = event.target.checked;

        if (state.simulation) {
            state.connected = false;
            setText("headerConnText", "Simulation Active");
            setText("sidebarEspStatus", "Sample Stream Active");
            showToast("Simulation enabled.");
        } else {
            showToast("Connecting to Backend...");
            connectBackend();
        }
    });

    // Sample now
    $("refreshNowBtn")?.addEventListener("click", () => {
        if (state.simulation) {
            simulateReading();
        } else {
            refreshBackend();
        }
    });

    // Simulate dry soil
    $("simulateDryBtn")?.addEventListener("click", () => {
        if (!state.simulation) {
            showToast("Enable Live Simulation first.");
            return;
        }

        const data = {
            ...generateSample(),
            soil_moisture: 15,
            water_level: 80
        };

        applyAutomaticPump(data);
        data.pump_state = state.pumpOn;

        processReading(data, "Simulation");
        showToast("Dry soil simulation completed.");
    });

    // Auto mode
    $("modeAutoBtn")?.addEventListener("click", () => {
        if (!state.simulation) {
            showToast("Pump control is disabled in Backend mode.");
            return;
        }

        state.mode = "auto";

        if (state.latest) {
            applyAutomaticPump(state.latest);
        }

        updatePumpDisplay();
    });

    // Manual mode
    $("modeManualBtn")?.addEventListener("click", () => {
        if (!state.simulation) {
            showToast("Pump control is disabled in Backend mode.");
            return;
        }

        state.mode = "manual";
        updatePumpDisplay();
    });

    // Pump button
    $("pumpToggleBtn")?.addEventListener("click", () => {
        if (!state.simulation) {
            showToast("Pump control is disabled until the API is secured.");
            return;
        }

        if (state.mode !== "manual") {
            showToast("Switch to Manual mode first.");
            return;
        }

        if (state.latest?.water_level < 15 && !state.pumpOn) {
            showToast("Cannot turn on: water level is too low.");
            return;
        }

        state.pumpOn = !state.pumpOn;
        updatePumpDisplay();
        showToast("Simulation pump state updated.");
    });

    // Threshold
    $("thresholdSlider")?.addEventListener("input", event => {
        state.threshold = Number(event.target.value);
        updatePumpDisplay();
    });

    // Clear alerts
    $("clearAlertsBtn")?.addEventListener("click", () => {
        state.alerts = [];
        renderAlerts();
    });

    // Export
    $("exportCsvBtn")?.addEventListener("click", exportCSV);

    // History filter
    $("historyFilterSelect")?.addEventListener("change", renderHistory);

    // Historical range
    document.querySelectorAll(".hist-chip").forEach(button => {
        button.addEventListener("click", () => {
            document.querySelectorAll(".hist-chip").forEach(item => {
                item.classList.remove("active");
            });

            button.classList.add("active");
            state.historyRange = button.dataset.range;

            updateHistoricalChart();
        });
    });

    // Chart filters
    document.querySelectorAll(".filter-chip").forEach(button => {
        button.addEventListener("click", () => {
            document.querySelectorAll(".filter-chip").forEach(item => {
                item.classList.remove("active");
            });

            button.classList.add("active");

            const filter = button.dataset.series;
            const datasets = state.realtimeChart?.data.datasets || [];

            datasets.forEach((dataset, index) => {
                dataset.hidden =
                    filter === "climate" ? index >= 2 :
                    filter === "soilWater" ? index < 2 :
                    false;
            });

            state.realtimeChart?.update();
        });
    });

    // ESP32 settings
    $("espConfigForm")?.addEventListener("submit", event => {
        event.preventDefault();

        const endpoint = $("espEndpoint").value.trim();

        localStorage.setItem("agropulse_endpoint", endpoint);
        localStorage.setItem(
            "agropulse_device",
            $("espDeviceId").value.trim()
        );

        state.interval = clamp(
            Number($("espInterval").value) || 3,
            1,
            60
        );

        showToast("ESP32 settings saved.");
        restartPolling();
    });

    // Connect button
    $("espConnectBtn")?.addEventListener("click", connectBackend);

    // Test payload (local only)
    $("testEsp32Btn")?.addEventListener("click", () => {
        const data = generateSample();
        processReading(data, "Test Simulation");
        showToast("Test payload displayed locally. Not sent to ESP32.");
    });
}

// ==========================================
// 14. RESTORE SETTINGS
// ==========================================

function restoreSettings() {
    const endpoint = localStorage.getItem("agropulse_endpoint");

    if (endpoint) {
        $("espEndpoint").value = endpoint;
    } else {
        $("espEndpoint").value = API_BASE + "/api/sensors";
    }

    const device = localStorage.getItem("agropulse_device");

    if (device) {
        $("espDeviceId").value = device;
    }

    $("espProtocol").value = "rest";
}

// ==========================================
// 15. POLLING
// ==========================================

let pollingTimer = null;

function restartPolling() {
    if (pollingTimer) {
        clearInterval(pollingTimer);
    }

    pollingTimer = setInterval(() => {
        if (state.simulation) {
            simulateReading();
        } else {
            refreshBackend();
        }
    }, state.interval * 1000);

    setText("sampleRateLabel", state.interval);
}

// ==========================================
// 16. INITIALIZATION
// ==========================================

function init() {
    restoreSettings();
    initCharts();
    initNavigation();
    initEvents();

    updatePumpDisplay();
    renderAlerts();

    state.simulation = $("liveStreamToggle")?.checked ?? true;

    if (state.simulation) {
        simulateReading();
    }

    restartPolling();

    console.log("AgroPulse Dashboard initialized.");
}

document.addEventListener("DOMContentLoaded", init);