window.addEventListener("DOMContentLoaded", () => {
  // ---------- Elements ----------
  const $ = (id) => document.getElementById(id);
  const themeToggle = $("theme-toggle");
  const dropArea = $("drop-area");
  const fileInput = $("file-input");
  const manualDataEntry = $("manual-data-entry");
  const chartContainer = $("chart__container");
  const fileList = $("file-list");
  const dropdownButton = $("dropdown-select");
  const generateChartBtn = $("generate-chart-btn");
  const graphTitleInput = $("graph-title-input");
  const xCaptionContainer = $("x-captions-container");
  const yCaptionContainer = $("y-captions-container");
  const selectXField = $("select-x-field");
  const selectYField = $("select-y-field");
  const fieldXModal = $("field-x-modal");
  const fieldYModal = $("field-y-modal");
  const resetFileBtn = $("reset-files-btn");
  const exportBtn = $("export-btn");
  const exportSelect = $("select-export");
  const printBtn = $("print-btn");
  const tablePlaceholder = $("table-placeholder");

  // ---------- State ----------
  let uploadedData = [];
  let chosenChartType = "Line";
  let graphTitleValue = "";
  let exportType = "png";
  let hasChart = false;
  let lastManual = "";
  let pieIndex = 0;
  const xFields = new Set();
  const yFields = new Set();
  const fieldColors = {};

  const FONT = "Inter, Arial, sans-serif";
  const PALETTE = ["#5b6cf0", "#8b4fe8", "#d048c8", "#e85d4a", "#f6b84a"];

  // ---------- Helpers ----------
  function createElement({
    tag,
    className,
    id,
    textContent,
    width,
    height,
    type,
  }) {
    const el = document.createElement(tag);
    if (id) el.id = id;
    if (className) el.className = className;
    if (textContent !== undefined && textContent !== null)
      el.textContent = textContent;
    if (width) el.width = width;
    if (height) el.height = height;
    if (type) el.type = type;
    return el;
  }

  const getColor = (i) => PALETTE[i % PALETTE.length];
  const getFieldColor = (field, i) => fieldColors[field] || getColor(i);

  function getTheme() {
    const cs = getComputedStyle(document.body);
    const v = (name, fallback) => cs.getPropertyValue(name).trim() || fallback;
    return {
      text: v("--text", "#0b0b12"),
      muted: v("--text-light", "#8a8a9a"),
      grid: v("--border", "#ececf2"),
      surface: v("--surface", "#ffffff"),
      ink: v("--ink", "#000000"),
      inkText: v("--ink-text", "#ffffff"),
    };
  }

  function hexToRgb(hex) {
    let h = hex.replace("#", "");
    if (h.length === 3)
      h = h
        .split("")
        .map((c) => c + c)
        .join("");
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  // Blend a hex colour towards white by t (0 = original, 1 = white)
  function tint(hex, t) {
    const [r, g, b] = hexToRgb(hex);
    return `rgb(${Math.round(r + (255 - r) * t)},${Math.round(g + (255 - g) * t)},${Math.round(b + (255 - b) * t)})`;
  }

  function vGrad(ctx, y0, y1, hex, topT = 0.35, botT = 0) {
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, tint(hex, topT));
    g.addColorStop(1, tint(hex, botT));
    return g;
  }

  function rr(ctx, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // Black pill label, as used for highlighted values in the design
  function pill(ctx, th, text, cx, cy) {
    ctx.font = `600 13px ${FONT}`;
    const w = ctx.measureText(text).width + 20;
    rr(ctx, cx - w / 2, cy - 13, w, 26, 9);
    ctx.fillStyle = th.ink;
    ctx.fill();
    ctx.fillStyle = th.inkText;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, cx, cy + 1);
    ctx.textBaseline = "alphabetic";
  }

  const trimNum = (x) => String(Math.round(x * 100) / 100);
  function fmt(n) {
    const a = Math.abs(n);
    if (a >= 1e9) return trimNum(n / 1e9) + "B";
    if (a >= 1e6) return trimNum(n / 1e6) + "M";
    if (a >= 1e4) return trimNum(n / 1e3) + "K";
    return trimNum(n);
  }
  const short = (s) => (s.length > 12 ? s.slice(0, 11) + "…" : s);

  function niceMax(max) {
    if (!isFinite(max) || max <= 0) return 1;
    const e = Math.pow(10, Math.floor(Math.log10(max)));
    const f = max / e;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * e;
  }

  function makeCanvas(id, w, h) {
    const dpr = window.devicePixelRatio || 1;
    const c = document.createElement("canvas");
    c.id = id;
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    c.style.width = w + "px";
    c.style.height = "auto";
    return { c, ctx: c.getContext("2d"), w, h, dpr };
  }

  function begin(cv) {
    cv.ctx.setTransform(cv.dpr, 0, 0, cv.dpr, 0, 0);
    cv.ctx.clearRect(0, 0, cv.w, cv.h);
    cv.ctx.setLineDash([]);
    cv.ctx.textAlign = "left";
    cv.ctx.textBaseline = "alphabetic";
  }

  function pointer(e, cv) {
    const r = cv.c.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) * cv.w) / r.width,
      y: ((e.clientY - r.top) * cv.h) / r.height,
    };
  }

  const chartWidth = () =>
    Math.min(1100, Math.max(480, Math.floor(chartContainer.clientWidth - 48)));

  function addCanvasToChartContainer(canvas, extra) {
    chartContainer.innerHTML = "";
    const wrap = createElement({ tag: "div" });
    wrap.style.cssText =
      "display:flex;flex-direction:column;align-items:center;gap:16px;width:100%";
    wrap.appendChild(canvas);
    if (extra) wrap.appendChild(extra);
    chartContainer.appendChild(wrap);
  }

  // ---------- Error toast ----------
  const errorCard = document.querySelector(".error-card");
  const messageText = errorCard.querySelector(".message-text");
  const subText = errorCard.querySelector(".sub-text");
  let errTimer;

  function showError(title = "", message = "") {
    messageText.textContent = title;
    subText.textContent = message;
    errorCard.style.display = "flex";
    errorCard.classList.remove("hide");
    errorCard.classList.remove("show");
    void errorCard.offsetWidth; // restart the animation
    errorCard.classList.add("show");
    clearTimeout(errTimer);
    errTimer = setTimeout(hideError, 5000);
  }

  function hideError() {
    errorCard.classList.add("hide");
    errorCard.classList.remove("show");
    errorCard.addEventListener(
      "transitionend",
      () => {
        if (errorCard.classList.contains("hide"))
          errorCard.style.display = "none";
      },
      { once: true },
    );
  }

  $("close-btn").addEventListener("click", hideError);

  // ---------- Theme ----------
  function applyTheme() {
    document.body.classList.toggle("dark-mode", themeToggle.checked);
    document.documentElement.setAttribute(
      "data-theme",
      themeToggle.checked ? "dark" : "light",
    );
    rerender();
  }
  themeToggle.addEventListener("change", applyTheme);

  // ---------- Upload ----------
  const preventDefaults = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };

  ["dragenter", "dragover", "dragleave", "drop"].forEach((n) =>
    dropArea.addEventListener(n, preventDefaults, false),
  );
  ["dragenter", "dragover"].forEach((n) =>
    dropArea.addEventListener(n, () => dropArea.classList.add("active"), false),
  );
  ["dragleave", "drop"].forEach((n) =>
    dropArea.addEventListener(
      n,
      () => dropArea.classList.remove("active"),
      false,
    ),
  );
  dropArea.addEventListener(
    "drop",
    (e) => handleFiles(e.dataTransfer.files),
    false,
  );
  dropArea.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", () => {
    handleFiles(fileInput.files);
    fileInput.value = "";
  });

  const extOf = (name) => name.split(".").pop().toLowerCase();

  function handleFiles(files) {
    [...files].forEach((file) => {
      if (["csv", "xls", "xlsx", "json"].includes(extOf(file.name)))
        readFile(file);
      else
        showError(
          "File type not supported",
          `${file.name} is not a CSV, Excel or JSON file.`,
        );
    });
  }

  function readFile(file) {
    const ext = extOf(file.name);
    const reader = new FileReader();
    reader.onerror = () => showError("Could not read file", file.name);

    if (ext === "json") {
      reader.onload = (e) => {
        try {
          const json = JSON.parse(e.target.result);
          if (
            !Array.isArray(json) ||
            !json.length ||
            typeof json[0] !== "object" ||
            json[0] === null
          )
            throw new Error();
          loadDataset(json, file);
        } catch (err) {
          showError(
            "Invalid JSON file",
            "Expected a non-empty array of objects.",
          );
        }
      };
      reader.readAsText(file);
    } else {
      reader.onload = (e) => {
        try {
          const wb =
            ext === "csv"
              ? XLSX.read(e.target.result, { type: "string" })
              : XLSX.read(new Uint8Array(e.target.result), { type: "array" });
          const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], {
            defval: "",
          });
          if (!rows.length) throw new Error();
          loadDataset(rows, file);
        } catch (err) {
          showError("Invalid file", `${file.name} has no readable rows.`);
        }
      };
      if (ext === "csv") reader.readAsText(file);
      else reader.readAsArrayBuffer(file);
    }
  }

  function loadDataset(data, file) {
    uploadedData = data;
    pieIndex = 0;
    hasChart = false;
    chartContainer.innerHTML = "";
    clearFields();
    createDataPreviewTable(data);
    if (file) {
      manualDataEntry.value = "";
      lastManual = "";
      displayFile(file);
    }
  }

  function displayFile(file) {
    fileList.innerHTML = "";
    const kb = Math.max(1, Math.round(file.size / 1024));
    fileList.appendChild(
      createElement({
        tag: "div",
        className: "file-item",
        textContent: `${file.name} · ${kb} KB`,
      }),
    );
  }

  // ---------- Preview table ----------
  function createDataPreviewTable(rows) {
    tablePlaceholder.innerHTML = "";
    const table = createElement({ tag: "table", id: "table" });
    const keys = Object.keys(rows[0]);

    const thead = createElement({ tag: "thead" });
    const hr = createElement({ tag: "tr" });
    hr.appendChild(createElement({ tag: "th", textContent: "#" }));
    keys.forEach((k) =>
      hr.appendChild(createElement({ tag: "th", textContent: k })),
    );
    thead.appendChild(hr);

    const tbody = createElement({ tag: "tbody" });
    rows.slice(0, 500).forEach((row, i) => {
      const tr = createElement({ tag: "tr" });
      tr.appendChild(createElement({ tag: "th", textContent: i + 1 }));
      keys.forEach((k) =>
        tr.appendChild(createElement({ tag: "td", textContent: row[k] ?? "" })),
      );
      tbody.appendChild(tr);
    });

    table.append(thead, tbody);
    tablePlaceholder.appendChild(table);
  }

  // ---------- Manual data ----------
  function validateJsonData(json) {
    try {
      const parsed = JSON.parse(json);
      if (!Array.isArray(parsed) || !parsed.length)
        return {
          error: "Data must be a non-empty array of objects.",
          data: null,
        };
      const bad = parsed.findIndex(
        (item) =>
          typeof item !== "object" || item === null || Array.isArray(item),
      );
      if (bad !== -1)
        return { error: `Item at index ${bad} is not an object.`, data: null };
      return { error: null, data: parsed };
    } catch (err) {
      return { error: "Invalid JSON: " + err.message, data: null };
    }
  }

  // ---------- Fields (X / Y) ----------
  let xModalBuilt = false;
  let yModalBuilt = false;

  function clearFields() {
    xFields.clear();
    yFields.clear();
    Object.keys(fieldColors).forEach((k) => delete fieldColors[k]);
    xCaptionContainer.innerHTML = "";
    yCaptionContainer.innerHTML = "";
    fieldXModal.innerHTML = "";
    fieldYModal.innerHTML = "";
    fieldXModal.classList.add("hide");
    fieldYModal.classList.add("hide");
    xModalBuilt = false;
    yModalBuilt = false;
  }

  function toggleModal(axis) {
    if (!uploadedData.length)
      return showError("No data yet", "Upload a file or enter JSON first.");
    const modal = axis === "x" ? fieldXModal : fieldYModal;
    const other = axis === "x" ? fieldYModal : fieldXModal;
    other.classList.add("hide");
    if (!(axis === "x" ? xModalBuilt : yModalBuilt)) {
      modal.appendChild(createFieldModal(uploadedData[0], axis));
      if (axis === "x") xModalBuilt = true;
      else yModalBuilt = true;
    }
    modal.classList.toggle("hide");
  }

  selectXField.addEventListener("click", () => toggleModal("x"));
  selectYField.addEventListener("click", () => toggleModal("y"));

  document.addEventListener("click", (e) => {
    [
      [fieldXModal, selectXField],
      [fieldYModal, selectYField],
    ].forEach(([modal, btn]) => {
      if (!modal.contains(e.target) && !btn.contains(e.target))
        modal.classList.add("hide");
    });
  });

  function createFieldModal(fields, axis) {
    const box = createElement({
      tag: "div",
      className: "fields__axis__container",
    });
    Object.keys(fields).forEach((key) => {
      const row = createElement({
        tag: "div",
        className: "field__axis__container",
      });
      row.appendChild(
        createElement({
          tag: "span",
          className: "field__axis",
          textContent: `${key}: ${fields[key]}`,
        }),
      );
      row.addEventListener("click", () => {
        addField(key, axis);
        if (axis === "x") fieldXModal.classList.add("hide");
      });
      box.appendChild(row);
    });
    return box;
  }

  function addField(fieldKey, axis) {
    if (xFields.has(fieldKey) || yFields.has(fieldKey)) {
      return showError(
        "Field already added",
        `"${fieldKey}" is already used on an axis.`,
      );
    }
    if (axis === "x") {
      xFields.clear();
      xCaptionContainer.innerHTML = "";
    }

    const item = createElement({
      tag: "div",
      className: "field__axis__container",
    });
    const remove = createElement({
      tag: "span",
      className: "material-symbols-outlined remove_field_icon",
      textContent: "close",
    });

    if (axis === "y") {
      const input = createElement({ tag: "input", type: "color" });
      const color = getColor(yFields.size);
      fieldColors[fieldKey] = fieldColors[fieldKey] || color;
      input.value = fieldColors[fieldKey];
      input.style.cssText =
        "width:34px;height:34px;padding:0;border:0;border-radius:50%;background:none;cursor:pointer;flex:none";
      input.addEventListener("input", (e) => {
        fieldColors[fieldKey] = e.target.value;
        rerender();
      });
      item.appendChild(input);
    }

    item.appendChild(
      createElement({
        tag: "span",
        className: "field__axis",
        textContent: fieldKey,
      }),
    );
    item.appendChild(remove);

    remove.addEventListener("click", () => {
      if (axis === "x") xFields.delete(fieldKey);
      else {
        yFields.delete(fieldKey);
        delete fieldColors[fieldKey];
      }
      item.remove();
      if (hasChart && (!xFields.size || !yFields.size)) {
        hasChart = false;
        chartContainer.innerHTML = "";
      }
      rerender();
    });

    if (axis === "x") {
      xFields.add(fieldKey);
      xCaptionContainer.appendChild(item);
    } else {
      yFields.add(fieldKey);
      yCaptionContainer.appendChild(item);
    }
    rerender();
  }

  function ensureFields() {
    if (xFields.size && yFields.size) return true;
    const first = uploadedData[0] || {};
    if (
      !xFields.size &&
      !yFields.size &&
      "label" in first &&
      "value" in first
    ) {
      addField("label", "x");
      addField("value", "y");
      return true;
    }
    return false;
  }

  // Group rows by X field, summing numeric Y values for duplicates
  function prepareData() {
    const x = [...xFields][0];
    const ys = [...yFields];
    const map = new Map();
    uploadedData.forEach((row) => {
      const key = String(row[x] ?? "");
      let agg = map.get(key);
      if (!agg) {
        agg = {};
        ys.forEach((y) => (agg[y] = 0));
        map.set(key, agg);
      }
      ys.forEach((y) => {
        const v = parseFloat(row[y]);
        if (isFinite(v)) agg[y] += v;
      });
    });
    const rows = [...map.values()];
    const hasNumbers = uploadedData.some((row) =>
      ys.some((y) => isFinite(parseFloat(row[y]))),
    );
    return { xName: x, ys, labels: [...map.keys()], rows, hasNumbers };
  }

  // ---------- Customization ----------
  graphTitleInput.addEventListener("input", (e) => {
    graphTitleValue = e.target.value;
    rerender();
  });

  resetFileBtn.addEventListener("click", () => {
    tablePlaceholder.innerHTML = "";
    uploadedData = [];
    lastManual = "";
    pieIndex = 0;
    hasChart = false;
    manualDataEntry.value = "";
    chartContainer.innerHTML = "";
    fileList.innerHTML = "";
    clearFields();
  });

  // ---------- Chart generation ----------
  dropdownButton.addEventListener("change", (e) => {
    chosenChartType = e.target.value;
    if (hasChart) drawChosenChart(chosenChartType, true);
  });

  generateChartBtn.addEventListener("click", () =>
    drawChosenChart(chosenChartType),
  );

  const rerender = () => {
    if (hasChart) drawChosenChart(chosenChartType, true);
  };

  let resizeTimer;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(rerender, 200);
  });

  function drawChosenChart(type, silent = false) {
    const fail = (title, msg) => {
      if (!silent) showError(title, msg);
      return false;
    };

    const manual = manualDataEntry.value.trim();
    if (manual) {
      const result = validateJsonData(manual);
      if (result.error) return fail("Invalid data", result.error);
      if (manual !== lastManual) {
        lastManual = manual;
        loadDataset(result.data, null);
      }
    }

    if (!uploadedData || !uploadedData.length)
      return fail("No data", "Upload a file or enter JSON data first.");
    if (!ensureFields())
      return fail(
        "Select fields",
        "Pick one X axis field and at least one Y axis field.",
      );

    const d = prepareData();
    if (!d.hasNumbers)
      return fail(
        "No numbers found",
        "The selected Y axis fields have no numeric values.",
      );

    hasChart = true;
    chosenChartType = type;
    if (type === "Bar") drawBarChart(d);
    else if (type === "Pie") drawPieChart(d);
    else drawLineChart(d);
    return true;
  }

  // ---------- Shared chart pieces ----------
  const titleOf = (d) =>
    graphTitleValue ||
    `${d.ys.length === 1 ? d.ys[0] : "Values"} by ${d.xName}`;

  // Title + pill-style legend (squares with rounded corners). Returns the y where the legend ends.
  function drawHeader(ctx, th, W, d, colors) {
    ctx.fillStyle = th.text;
    ctx.font = `600 20px ${FONT}`;
    ctx.fillText(titleOf(d), 0, 22);

    let x = 0;
    let y = 58;
    ctx.font = `500 14px ${FONT}`;
    d.ys.forEach((key, i) => {
      const tw = ctx.measureText(key).width;
      if (x > 0 && x + tw + 34 > W) {
        x = 0;
        y += 26;
      }
      rr(ctx, x, y - 11, 12, 12, 4);
      ctx.fillStyle = vGrad(ctx, y - 11, y + 1, colors[i], 0.3, 0);
      ctx.fill();
      ctx.fillStyle = th.muted;
      ctx.fillText(key, x + 20, y);
      x += tw + 44;
    });
    return y + 14;
  }

  function drawGrid(ctx, th, L, W, top, plotH, max) {
    ctx.font = `400 13px ${FONT}`;
    ctx.setLineDash([5, 6]);
    ctx.lineWidth = 1;
    for (let i = 0; i <= 5; i++) {
      const y = top + plotH - (i * plotH) / 5;
      ctx.strokeStyle = th.grid;
      ctx.beginPath();
      ctx.moveTo(L, y);
      ctx.lineTo(W, y);
      ctx.stroke();
      ctx.fillStyle = th.muted;
      ctx.textAlign = "left";
      ctx.fillText(fmt((max * i) / 5), 0, y + 4);
    }
    ctx.setLineDash([]);
  }

  function clampOffset(off, plotW, baseW) {
    return Math.min(0, Math.max(off, -(plotW - baseW)));
  }

  function attachPanZoom(cv, state, L, onChange) {
    cv.c.addEventListener(
      "wheel",
      (e) => {
        if (!(e.ctrlKey || e.metaKey)) return; // keep normal page scrolling
        e.preventDefault();
        const p = pointer(e, cv);
        const next = Math.min(
          8,
          Math.max(1, state.scale * (e.deltaY < 0 ? 1.12 : 1 / 1.12)),
        );
        state.offX = p.x - L - (p.x - L - state.offX) * (next / state.scale);
        state.scale = next;
        onChange();
      },
      { passive: false },
    );
    cv.c.addEventListener("mousedown", (e) => {
      if (state.scale <= 1) return;
      state.drag = true;
      state.startX = pointer(e, cv).x - state.offX;
      cv.c.style.cursor = "grabbing";
    });
    window.addEventListener("mouseup", () => {
      state.drag = false;
      cv.c.style.cursor = "default";
    });
  }

  // ---------- Line chart ----------
  function drawLineChart(d) {
    const W = chartWidth();
    const H = 460;
    const cv = makeCanvas("line-chart", W, H);
    const { ctx } = cv;
    const colors = d.ys.map((y, i) => getFieldColor(y, i));
    const n = d.labels.length;
    const L = 52;
    const state = { scale: 1, offX: 0, drag: false, startX: 0 };
    let active = n - 1;
    const defaultActive = n - 1;
    let geo = {};

    function draw() {
      const th = getTheme();
      begin(cv);
      const top = drawHeader(ctx, th, W, d, colors) + 14;
      const B = 46;
      const plotH = Math.max(120, H - top - B);
      const baseW = W - L - 8;
      const plotW = baseW * state.scale;
      const inset = 18;
      state.offX = clampOffset(state.offX, plotW, baseW);
      const step = n > 1 ? (plotW - inset * 2) / (n - 1) : 0;
      const xAt = (i) =>
        n > 1 ? L + inset + state.offX + i * step : L + baseW / 2;
      const max = niceMax(
        Math.max(...d.rows.flatMap((r) => d.ys.map((y) => r[y]))),
      );
      const yAt = (v) => top + plotH - (v / max) * plotH;
      geo = { L, inset, step, top, plotH };

      drawGrid(ctx, th, L, W, top, plotH, max);

      ctx.save();
      ctx.beginPath();
      ctx.rect(L - 6, 0, baseW + 12, H);
      ctx.clip();

      d.ys.forEach((y, s) => {
        const pts = d.rows.map((r, i) => [xAt(i), yAt(r[y])]);
        const path = () => {
          ctx.beginPath();
          pts.forEach(([px, py], i) => {
            if (i === 0) {
              ctx.moveTo(px, py);
              return;
            }
            const [qx, qy] = pts[i - 1];
            const mx = (qx + px) / 2;
            ctx.bezierCurveTo(mx, qy, mx, py, px, py);
          });
        };
        if (n > 1) {
          path();
          ctx.lineTo(pts[n - 1][0], top + plotH);
          ctx.lineTo(pts[0][0], top + plotH);
          ctx.closePath();
          const g = ctx.createLinearGradient(0, top, 0, top + plotH);
          g.addColorStop(0, tint(colors[s], 0.35));
          g.addColorStop(1, tint(colors[s], 0.95));
          ctx.globalAlpha = 0.45;
          ctx.fillStyle = g;
          ctx.fill();
          ctx.globalAlpha = 1;

          path();
          ctx.strokeStyle = vGrad(ctx, top, top + plotH, colors[s], 0, 0);
          ctx.strokeStyle = colors[s];
          ctx.lineWidth = 3;
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.stroke();
        }
        if (n <= 40) {
          pts.forEach(([px, py], i) => {
            ctx.beginPath();
            ctx.arc(px, py, i === active ? 6 : 4, 0, Math.PI * 2);
            ctx.fillStyle = th.surface;
            ctx.fill();
            ctx.lineWidth = 2.5;
            ctx.strokeStyle = colors[s];
            ctx.stroke();
          });
        }
      });

      // X labels
      const stride = Math.max(1, Math.ceil(64 / Math.max(step, 1)));
      ctx.font = `400 13px ${FONT}`;
      d.labels.forEach((label, i) => {
        const x = xAt(i);
        const y = top + plotH + 28;
        if (i === active) {
          pill(ctx, th, short(label), x, y - 4);
          return;
        }
        if (i % stride) return;
        ctx.fillStyle = th.muted;
        ctx.textAlign = "center";
        ctx.fillText(short(label), x, y);
      });

      // Value pills for the active point
      if (active >= 0 && active < n) {
        d.ys.forEach((y) => {
          const py = Math.max(top + 4, yAt(d.rows[active][y]) - 24);
          pill(ctx, th, fmt(d.rows[active][y]), xAt(active), py);
        });
      }
      ctx.restore();
    }

    cv.c.addEventListener("mousemove", (e) => {
      const p = pointer(e, cv);
      if (state.drag) {
        state.offX = p.x - state.startX;
        draw();
        return;
      }
      if (n > 1 && geo.step) {
        const idx = Math.round(
          (p.x - geo.L - geo.inset - state.offX) / geo.step,
        );
        const next = Math.min(n - 1, Math.max(0, idx));
        if (next !== active) {
          active = next;
          draw();
        }
      }
    });
    cv.c.addEventListener("mouseleave", () => {
      state.drag = false;
      active = defaultActive;
      draw();
    });
    attachPanZoom(cv, state, L, draw);

    draw();
    addCanvasToChartContainer(cv.c);
  }

  // ---------- Bar chart ----------
  function drawBarChart(d) {
    const W = chartWidth();
    const H = 460;
    const cv = makeCanvas("bar-chart", W, H);
    const { ctx } = cv;
    const colors = d.ys.map((y, i) => getFieldColor(y, i));
    const n = d.labels.length;
    const k = d.ys.length;
    const L = 52;
    const state = { scale: 1, offX: 0, drag: false, startX: 0 };
    const groupMax = d.rows.map((r) => Math.max(...d.ys.map((y) => r[y])));
    const defaultActive = groupMax.indexOf(Math.max(...groupMax));
    let active = defaultActive;
    let geo = {};

    function draw() {
      const th = getTheme();
      begin(cv);
      const top = drawHeader(ctx, th, W, d, colors) + 30;
      const B = 46;
      const plotH = Math.max(120, H - top - B);
      const baseW = W - L - 8;
      const plotW = baseW * state.scale;
      const slot = plotW / n;
      state.offX = clampOffset(state.offX, plotW, baseW);
      const max = niceMax(Math.max(...groupMax));
      geo = { slot, L };

      drawGrid(ctx, th, L, W, top, plotH, max);

      ctx.save();
      ctx.beginPath();
      ctx.rect(L - 6, 0, baseW + 12, H);
      ctx.clip();

      const gap = 6;
      const barW = Math.min(56, Math.max(6, (slot * 0.72 - (k - 1) * gap) / k));
      const groupW = k * barW + (k - 1) * gap;
      const base = top + plotH;

      d.rows.forEach((row, i) => {
        const gx = L + state.offX + slot * (i + 0.5) - groupW / 2;
        d.ys.forEach((y, j) => {
          const h = (row[y] / max) * plotH;
          const x = gx + j * (barW + gap);
          const dim = k === 1 && i !== active; // single series: only the active bar is vivid
          rr(ctx, x, base - h, barW, Math.max(h, 0), 12);
          ctx.fillStyle = dim
            ? vGrad(ctx, base - h, base, colors[j], 0.84, 0.7)
            : vGrad(ctx, base - h, base, colors[j], 0.3, 0);
          if (h > 0) ctx.fill();
          if (barW >= 22 || i === active) {
            ctx.fillStyle = th.text;
            ctx.font = `500 13px ${FONT}`;
            ctx.textAlign = "center";
            ctx.fillText(fmt(row[y]), x + barW / 2, base - h - 10);
          }
        });
      });

      const stride = Math.max(1, Math.ceil(64 / Math.max(slot, 1)));
      d.labels.forEach((label, i) => {
        const x = L + state.offX + slot * (i + 0.5);
        const y = base + 28;
        if (i === active) {
          pill(ctx, th, short(label), x, y - 4);
          return;
        }
        if (i % stride) return;
        ctx.fillStyle = th.muted;
        ctx.font = `400 13px ${FONT}`;
        ctx.textAlign = "center";
        ctx.fillText(short(label), x, y);
      });
      ctx.restore();
    }

    cv.c.addEventListener("mousemove", (e) => {
      const p = pointer(e, cv);
      if (state.drag) {
        state.offX = p.x - state.startX;
        draw();
        return;
      }
      const idx = Math.floor((p.x - geo.L - state.offX) / geo.slot);
      if (idx >= 0 && idx < n && idx !== active) {
        active = idx;
        draw();
      }
    });
    cv.c.addEventListener("mouseleave", () => {
      state.drag = false;
      active = defaultActive;
      draw();
    });
    attachPanZoom(cv, state, L, draw);

    draw();
    addCanvasToChartContainer(cv.c);
  }

  // ---------- Donut chart ----------
  function drawPieChart(d) {
    const W = chartWidth();
    const wide = W >= 640;
    const R = wide ? Math.min(180, W * 0.28) : Math.min(150, W / 2 - 30);
    const H = wide ? 460 : 200 + R * 2 + 40 + d.ys.length * 30;
    const cv = makeCanvas("pie-chart", W, H);
    const { ctx } = cv;
    const colors = d.ys.map((y, i) => getFieldColor(y, i));
    const n = d.rows.length;
    pieIndex = Math.min(pieIndex, n - 1);

    function draw() {
      const th = getTheme();
      begin(cv);
      const row = d.rows[pieIndex];
      const items = d.ys.map((y, i) => ({
        name: y,
        v: row[y],
        color: colors[i],
      }));
      const total = items.reduce((s, it) => s + Math.max(0, it.v), 0);

      ctx.fillStyle = th.text;
      ctx.font = `600 20px ${FONT}`;
      ctx.fillText(titleOf(d), 0, 22);
      ctx.fillStyle = th.muted;
      ctx.font = `400 15px ${FONT}`;
      ctx.fillText(`${d.xName}: ${d.labels[pieIndex]}`, 0, 66);
      ctx.fillStyle = th.text;
      ctx.font = `600 40px ${FONT}`;
      ctx.fillText(fmt(total), 0, 112);

      const cx = wide ? W - R - 30 : W / 2;
      const cy = wide ? H / 2 + 16 : 160 + R;
      const thick = R * 0.36;
      const rm = R - thick / 2;
      const legendY = wide
        ? Math.max(170, H - 40 - d.ys.length * 30)
        : cy + R + 40;

      items.forEach((it, i) => {
        const y = legendY + i * 30;
        rr(ctx, 0, y - 11, 12, 12, 4);
        ctx.fillStyle = vGrad(ctx, y - 11, y + 1, it.color, 0.3, 0);
        ctx.fill();
        ctx.fillStyle = th.muted;
        ctx.font = `400 15px ${FONT}`;
        ctx.fillText(it.name, 22, y);
        ctx.fillStyle = th.text;
        ctx.font = `500 15px ${FONT}`;
        const vt = fmt(it.v);
        ctx.fillText(
          vt,
          Math.min(wide ? 300 : W - 20, W - 20) - ctx.measureText(vt).width,
          y,
        );
      });

      if (total <= 0) return;

      const maxV = Math.max(...items.map((it) => it.v));
      let ang = -Math.PI / 2;
      const gap = items.filter((it) => it.v > 0).length > 1 ? 0.04 : 0;
      ctx.lineWidth = thick;

      items.forEach((it) => {
        if (it.v <= 0) return;
        const sweep = (it.v / total) * Math.PI * 2;
        const g = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
        g.addColorStop(0, tint(it.color, 0.4));
        g.addColorStop(1, it.color);
        ctx.strokeStyle = g;

        const cap = thick / 2 / rm;
        ctx.beginPath();
        if (!gap) {
          ctx.lineCap = "butt";
          ctx.arc(cx, cy, rm, 0, Math.PI * 2);
        } else if (sweep - gap > cap * 2 + 0.03) {
          ctx.lineCap = "round";
          ctx.arc(cx, cy, rm, ang + gap / 2 + cap, ang + sweep - gap / 2 - cap);
        } else if (sweep - gap > 0.01) {
          ctx.lineCap = "butt";
          ctx.arc(cx, cy, rm, ang + gap / 2, ang + sweep - gap / 2);
        }
        ctx.stroke();

        const mid = ang + sweep / 2;
        const lx = cx + Math.cos(mid) * rm;
        const ly = cy + Math.sin(mid) * rm;
        if (sweep * rm > 30) {
          if (it.v === maxV) {
            pill(ctx, th, fmt(it.v), lx, ly);
          } else {
            ctx.fillStyle = "#ffffff";
            ctx.font = `600 13px ${FONT}`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(fmt(it.v), lx, ly + 1);
            ctx.textBaseline = "alphabetic";
            ctx.textAlign = "left";
          }
        }
        ang += sweep;
      });

      ctx.textAlign = "center";
      ctx.fillStyle = th.text;
      ctx.font = `600 24px ${FONT}`;
      ctx.fillText(short(d.labels[pieIndex]), cx, cy + 6);
      ctx.fillStyle = th.muted;
      ctx.font = `400 13px ${FONT}`;
      ctx.fillText(d.xName, cx, cy + 28);
      ctx.textAlign = "left";
    }

    let extra = null;
    if (n > 1) {
      extra = createElement({ tag: "div" });
      extra.style.cssText =
        "display:flex;gap:12px;flex-wrap:wrap;justify-content:center";
      const prev = createElement({
        tag: "button",
        textContent: `Previous ${d.xName}`,
        className: "button-secondary",
      });
      const next = createElement({
        tag: "button",
        textContent: `Next ${d.xName}`,
        className: "button-primary",
      });
      prev.type = next.type = "button";
      prev.addEventListener("click", () => {
        pieIndex = (pieIndex - 1 + n) % n;
        draw();
      });
      next.addEventListener("click", () => {
        pieIndex = (pieIndex + 1) % n;
        draw();
      });
      extra.append(prev, next);
    }

    draw();
    addCanvasToChartContainer(cv.c, extra);
  }

  // ---------- Export & print ----------
  // Copy the chart onto a solid background so exports look right in both themes
  function snapshotCanvas() {
    const src = chartContainer.querySelector("canvas");
    if (!src) return null;
    const out = document.createElement("canvas");
    out.width = src.width;
    out.height = src.height;
    const o = out.getContext("2d");
    o.fillStyle = getTheme().surface;
    o.fillRect(0, 0, out.width, out.height);
    o.drawImage(src, 0, 0);
    return out;
  }

  function openPrintWindow(canvas) {
    const win = window.open("", "_blank");
    if (!win)
      return showError(
        "Pop-up blocked",
        "Allow pop-ups for this site to print or export PDF.",
      );
    const title = (graphTitleValue || "Chart").replace(/[<>&]/g, "");
    win.document.write(
      `<html><head><title>${title}</title></head><body style="margin:0"><img src="${canvas.toDataURL("image/png")}" style="width:100%;height:auto" /></body></html>`,
    );
    win.document.close();
    win.onload = () => win.print();
  }

  function download(href, name) {
    const a = document.createElement("a");
    a.href = href;
    a.download = name;
    a.click();
  }

  exportSelect.addEventListener("change", (e) => {
    exportType = e.target.value;
  });

  exportBtn.addEventListener("click", () => {
    const canvas = snapshotCanvas();
    if (!canvas)
      return showError("No chart to export", "Generate a chart first.");

    if (exportType === "png") {
      download(canvas.toDataURL("image/png", 1.0), "graph.png");
    } else if (exportType === "svg") {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${canvas.width}" height="${canvas.height}" version="1.1"><image x="0" y="0" width="${canvas.width}" height="${canvas.height}" href="${canvas.toDataURL("image/png")}"/></svg>`;
      const url = URL.createObjectURL(
        new Blob([svg], { type: "image/svg+xml;charset=utf-8" }),
      );
      download(url, "graph.svg");
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } else {
      openPrintWindow(canvas);
    }
  });

  function printChart() {
    const canvas = snapshotCanvas();
    if (!canvas)
      return showError("No chart to print", "Generate a chart first.");
    openPrintWindow(canvas);
  }

  printBtn.addEventListener("click", printChart);

  window.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.code === "KeyP") {
      e.preventDefault();
      printChart();
    }
  });

  applyTheme();
});
