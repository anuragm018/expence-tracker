"use strict";

// MVP Expense Tracker Logic
(() => {
  const STORAGE_KEY = "expenseTracker:items";

  const dom = {
    form: document.getElementById("expenseForm"),
    date: document.getElementById("date"),
    category: document.getElementById("category"),
    amount: document.getElementById("amount"),
    note: document.getElementById("note"),
    tableBody: document.getElementById("tableBody"),
    emptyState: document.getElementById("emptyState"),
    totalWeek: document.getElementById("totalWeek"),
    totalMonth: document.getElementById("totalMonth"),
    rangeButtons: document.querySelectorAll(".range-btn"),
    exportCsv: document.getElementById("exportCsv"),
    clearAll: document.getElementById("clearAll"),
    weekCanvas: document.getElementById("weekChart"),
    monthCanvas: document.getElementById("monthChart"),
  };

  // ---------- Utilities ----------
  const currency = new Intl.NumberFormat(undefined, { style: "currency", currency: guessCurrency() });

  function guessCurrency(){
    // Try to infer currency from locale; fallback to INR
    try {
      const parts = new Intl.NumberFormat().formatToParts(1);
      // simple probe for region; not perfect, but fine for MVP
      return (Intl.NumberFormat().resolvedOptions().currency) || "INR";
    } catch { return "INR"; }
  }

  function readStorage(){
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch { return []; }
  }
  function writeStorage(items){
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  }

  function startOfWeek(date){
    const d = new Date(date);
    const day = (d.getDay() + 6) % 7; // make Monday=0
    d.setHours(0,0,0,0);
    d.setDate(d.getDate() - day);
    return d;
  }
  function endOfWeek(date){
    const s = startOfWeek(date);
    const e = new Date(s);
    e.setDate(e.getDate() + 6);
    e.setHours(23,59,59,999);
    return e;
  }
  function startOfMonth(date){
    const d = new Date(date);
    return new Date(d.getFullYear(), d.getMonth(), 1, 0,0,0,0);
  }
  function endOfMonth(date){
    const d = new Date(date);
    return new Date(d.getFullYear(), d.getMonth()+1, 0, 23,59,59,999);
  }
  function toISODateString(date){
    return new Date(date).toISOString().slice(0,10);
  }

  // ---------- State ----------
  let allExpenses = readStorage();
  let currentRange = "month"; // week | month | all
  let weekChart, monthChart;

  // default date to today
  const todayIso = new Date().toISOString().slice(0, 10);
  if (dom.date) dom.date.value = todayIso;

  // ---------- Rendering ----------
  function render(){
    const filtered = applyRangeFilter(allExpenses, currentRange);
    renderTable(filtered);
    renderTotals();
    renderCharts();
  }

  function applyRangeFilter(items, range){
    if (range === "all") return items;
    const now = new Date();
    let start, end;
    if (range === "week") { start = startOfWeek(now); end = endOfWeek(now); }
    if (range === "month") { start = startOfMonth(now); end = endOfMonth(now); }
    return items.filter(it => {
      const d = new Date(it.dateISO);
      return d >= start && d <= end;
    });
  }

  function renderTable(items){
    dom.tableBody.innerHTML = "";
    if (!items.length){
      dom.emptyState.hidden = false;
      return;
    }
    dom.emptyState.hidden = true;
    const fragment = document.createDocumentFragment();
    for (const exp of items){
      const tr = document.createElement("tr");
      const dateTd = document.createElement("td");
      dateTd.textContent = exp.dateISO;
      const catTd = document.createElement("td");
      catTd.textContent = exp.category;
      const amtTd = document.createElement("td");
      amtTd.className = "number";
      amtTd.textContent = currency.format(exp.amount);
      const noteTd = document.createElement("td");
      noteTd.textContent = exp.note || "";
      const actionTd = document.createElement("td");
      const delBtn = document.createElement("button");
      delBtn.textContent = "Delete";
      delBtn.addEventListener("click", () => deleteExpense(exp.id));
      actionTd.appendChild(delBtn);
      tr.append(dateTd, catTd, amtTd, noteTd, actionTd);
      fragment.appendChild(tr);
    }
    dom.tableBody.appendChild(fragment);
  }

  function sumInRange(range){
    const items = applyRangeFilter(allExpenses, range);
    return items.reduce((acc, it) => acc + Number(it.amount || 0), 0);
  }

  function renderTotals(){
    dom.totalWeek.textContent = currency.format(sumInRange("week"));
    dom.totalMonth.textContent = currency.format(sumInRange("month"));
  }

  // ---------- CRUD ----------
  function addExpense(data){
    const expense = {
      id: cryptoRandomId(),
      dateISO: data.dateISO,
      category: data.category,
      amount: Number(data.amount),
      note: data.note || "",
    };
    allExpenses.push(expense);
    writeStorage(allExpenses);
    render();
  }

  function deleteExpense(id){
    allExpenses = allExpenses.filter(e => e.id !== id);
    writeStorage(allExpenses);
    render();
  }

  function cryptoRandomId(){
    if (window.crypto?.randomUUID) return crypto.randomUUID();
    return "id-" + Math.random().toString(36).slice(2) + Date.now().toString(36);
  }

  // ---------- Charts ----------
  function renderCharts(){
    renderWeekChart();
    renderMonthCategoryChart();
  }

  function renderWeekChart(){
    const now = new Date();
    const start = startOfWeek(now);
    const labels = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
    const sums = new Array(7).fill(0);
    for (const exp of allExpenses){
      const d = new Date(exp.dateISO);
      if (d < start || d > endOfWeek(now)) continue;
      const idx = (d.getDay() + 6) % 7;
      sums[idx] += Number(exp.amount);
    }
    if (weekChart) weekChart.destroy();
    weekChart = new Chart(dom.weekCanvas, {
      type: "bar",
      data: { labels, datasets: [{ label: "Amount", data: sums, backgroundColor: "#22c55e" }] },
      options: { responsive: true, plugins: { legend: { display: false } }, scales: { y: { ticks: { callback: v => currency.format(v) }}}}
    });
  }

  function renderMonthCategoryChart(){
    const now = new Date();
    const start = startOfMonth(now); const end = endOfMonth(now);
    const categoryToSum = Object.create(null);
    for (const exp of allExpenses){
      const d = new Date(exp.dateISO);
      if (d < start || d > end) continue;
      categoryToSum[exp.category] = (categoryToSum[exp.category] || 0) + Number(exp.amount);
    }
    const labels = Object.keys(categoryToSum);
    const data = labels.map(l => categoryToSum[l]);
    const colors = ["#22c55e","#60a5fa","#f59e0b","#ef4444","#a78bfa","#34d399","#f472b6","#f97316"]; 
    if (monthChart) monthChart.destroy();
    monthChart = new Chart(dom.monthCanvas, {
      type: "doughnut",
      data: { labels, datasets: [{ data, backgroundColor: colors }] },
      options: { responsive: true, plugins: { legend: { position: "bottom" }}}
    });
  }

  // ---------- CSV Export ----------
  function exportCsv(){
    const items = applyRangeFilter(allExpenses, currentRange);
    const rows = [["date","category","amount","note"], ...items.map(i => [i.dateISO, i.category, String(i.amount), (i.note || "").replaceAll("\"","'")])];
    const csv = rows.map(r => r.map(field => `"${String(field).replaceAll("\"","\"\"")}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `expenses_${currentRange}_${toISODateString(new Date())}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  // ---------- Events ----------
  dom.form.addEventListener("submit", (e) => {
    e.preventDefault();
    const dateISO = dom.date.value;
    const category = dom.category.value.trim();
    const amount = Number(dom.amount.value);
    const note = dom.note.value.trim();
    if (!dateISO || !category || !(amount > 0)) return;
    addExpense({ dateISO, category, amount, note });
    dom.amount.value = "";
    dom.note.value = "";
  });

  dom.rangeButtons.forEach(btn => btn.addEventListener("click", () => {
    dom.rangeButtons.forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    currentRange = btn.dataset.range;
    render();
  }));

  dom.exportCsv.addEventListener("click", exportCsv);
  dom.clearAll.addEventListener("click", () => {
    if (!confirm("Clear all expenses?")) return;
    allExpenses = [];
    writeStorage(allExpenses);
    render();
  });

  // ---------- Init ----------
  render();
})();


