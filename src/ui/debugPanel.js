import { DEFAULT_PARAMS, PARAM_SCHEMA, linkedDamping } from '../params/defaultParams.js';
import {
  saveParams,
  saveParamsNow,
  clearSavedParams,
  parseParamsFile,
  downloadParamsFile,
} from '../params/paramStorage.js';

function formatValue(value, step) {
  const decimals = String(step).includes('.') ? String(step).split('.')[1].length : 0;
  return Number(value).toFixed(decimals);
}

function hexToInput(hex) {
  return `#${hex.toString(16).padStart(6, '0')}`;
}

function inputToHex(str) {
  return parseInt(str.replace('#', ''), 16);
}

function createSliderRow(schema, value, onChange, disabled = false) {
  const row = document.createElement('label');
  row.className = 'panel-row';
  if (disabled) row.classList.add('disabled');

  const header = document.createElement('div');
  header.className = 'panel-row-head';

  const name = document.createElement('span');
  name.className = 'panel-row-label';
  name.textContent = schema.label;

  const val = document.createElement('span');
  val.className = 'panel-row-value';
  val.textContent = formatValue(value, schema.step);

  header.append(name, val);

  const input = document.createElement('input');
  input.type = 'range';
  input.min = schema.min;
  input.max = schema.max;
  input.step = schema.step;
  input.value = value;
  input.disabled = disabled;

  input.addEventListener('input', () => {
    const next = parseFloat(input.value);
    val.textContent = formatValue(next, schema.step);
    onChange(next);
  });

  row.append(header, input);
  return { row, input, val };
}

function createColorRow(schema, value, onChange) {
  const row = document.createElement('label');
  row.className = 'panel-row panel-color';

  const header = document.createElement('div');
  header.className = 'panel-row-head';

  const name = document.createElement('span');
  name.className = 'panel-row-label';
  name.textContent = schema.label;

  const val = document.createElement('span');
  val.className = 'panel-row-value';
  val.textContent = hexToInput(value);

  header.append(name, val);

  const input = document.createElement('input');
  input.type = 'color';
  input.value = hexToInput(value);
  input.addEventListener('input', () => {
    const next = inputToHex(input.value);
    val.textContent = input.value;
    onChange(next);
  });

  row.append(header, input);
  return { row, input, val };
}

function createToggleRow(label, checked, onChange) {
  const row = document.createElement('label');
  row.className = 'panel-row panel-toggle';

  const name = document.createElement('span');
  name.textContent = label;

  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = checked;
  input.addEventListener('change', () => onChange(input.checked));

  row.append(name, input);
  return { row, input };
}

function createActionButton(label, className) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = className;
  btn.textContent = label;
  return btn;
}

export function createDebugPanel({ bubble, renderer, onVisualChange }) {
  const panel = document.getElementById('panel');
  const controls = { visual: {}, interaction: {} };
  let autoToggle = null;
  let fileStatusEl = null;

  const priorityOrder = { high: 0, medium: 1, low: 2 };
  const sortSchema = (items) => [...items].sort(
    (a, b) => priorityOrder[a.priority] - priorityOrder[b.priority],
  );

  function addSection(title) {
    const h = document.createElement('h3');
    h.textContent = title;
    panel.appendChild(h);
    const body = document.createElement('div');
    body.className = 'panel-section';
    panel.appendChild(body);
    return body;
  }

  function notifyVisual() {
    onVisualChange?.(bubble.getParams().visual);
  }

  function persist() {
    saveParams(bubble.getParams());
  }

  function setFileStatus(message, isError = false) {
    if (!fileStatusEl) return;
    fileStatusEl.textContent = message;
    fileStatusEl.classList.toggle('panel-file-status-error', isError);
  }

  function refreshLinkedUI() {
    const p = bubble.getParams();
    const thicknessDisabled = p.visual.transmission < 0.15;
    if (controls.visual.thickness) {
      controls.visual.thickness.row.classList.toggle('disabled', thicknessDisabled);
      controls.visual.thickness.input.disabled = thicknessDisabled;
    }
    if (controls.interaction.damping) {
      const auto = p.interaction.autoDamping;
      controls.interaction.damping.row.classList.toggle('disabled', auto);
      controls.interaction.damping.input.disabled = auto;
      if (auto) {
        const d = linkedDamping(p.interaction.springStiffness);
        controls.interaction.damping.val.textContent = formatValue(d, 0.5);
        controls.interaction.damping.input.value = d;
      }
    }
  }

  function syncPanelFromParams(params) {
    for (const schema of PARAM_SCHEMA.visual) {
      const ctrl = controls.visual[schema.key];
      if (!ctrl) continue;
      const v = params.visual[schema.key];
      if (schema.type === 'color') {
        ctrl.input.value = hexToInput(v);
        ctrl.val.textContent = hexToInput(v);
      } else {
        ctrl.input.value = v;
        ctrl.val.textContent = formatValue(v, schema.step);
      }
    }

    for (const schema of PARAM_SCHEMA.interaction) {
      const ctrl = controls.interaction[schema.key];
      if (!ctrl) continue;
      const v = params.interaction[schema.key];
      ctrl.input.value = v;
      ctrl.val.textContent = formatValue(v, schema.step);
    }

    if (autoToggle) {
      autoToggle.input.checked = params.interaction.autoDamping;
    }
    refreshLinkedUI();
  }

  async function applyParams(params, { immediateSave = true } = {}) {
    bubble.params = structuredClone(params);
    bubble.applyVisualParams(bubble.params.visual);
    bubble.applyInteractionParams(bubble.params.interaction);
    syncPanelFromParams(bubble.params);
    notifyVisual();

    if (immediateSave) {
      await saveParamsNow(bubble.getParams());
    } else {
      persist();
    }
  }

  const fileSection = addSection('参数文件');
  const fileActions = document.createElement('div');
  fileActions.className = 'panel-file-actions';

  const importInput = document.createElement('input');
  importInput.type = 'file';
  importInput.accept = '.json,application/json';
  importInput.className = 'panel-file-input';

  const importBtn = createActionButton('导入 params.json', 'panel-btn');
  importBtn.addEventListener('click', () => importInput.click());

  importInput.addEventListener('change', async () => {
    const file = importInput.files?.[0];
    importInput.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const params = parseParamsFile(text);
      await applyParams(params);
      setFileStatus(`已应用 ${file.name}`);
    } catch (err) {
      console.error('[params] import failed', err);
      setFileStatus('导入失败：文件格式无效', true);
    }
  });

  const exportBtn = createActionButton('导出 params.json', 'panel-btn panel-btn-secondary');
  exportBtn.addEventListener('click', () => {
    downloadParamsFile(bubble.getParams());
    setFileStatus('已下载当前参数');
  });

  fileActions.append(importBtn, exportBtn);
  fileSection.appendChild(fileActions);

  fileStatusEl = document.createElement('p');
  fileStatusEl.className = 'panel-file-status';
  fileStatusEl.textContent = '开发模式下修改会自动写入 public/params.json';
  fileSection.appendChild(fileStatusEl);

  const visualSection = addSection('视觉效果');
  for (const schema of sortSchema(PARAM_SCHEMA.visual)) {
    const value = bubble.getParams().visual[schema.key];

    if (schema.type === 'color') {
      const ctrl = createColorRow(schema, value, (v) => {
        bubble.setParam('visual', schema.key, v);
        notifyVisual();
        persist();
      });
      controls.visual[schema.key] = ctrl;
      visualSection.appendChild(ctrl.row);
      continue;
    }

    const ctrl = createSliderRow(
      schema,
      value,
      (v) => {
        bubble.setParam('visual', schema.key, v);
        if (schema.key === 'transmission') refreshLinkedUI();
        if (schema.key === 'exposure') renderer.toneMappingExposure = v;
        notifyVisual();
        persist();
      },
      schema.link === 'transmission'
        ? bubble.getParams().visual.transmission < 0.15
        : false,
    );
    controls.visual[schema.key] = ctrl;
    visualSection.appendChild(ctrl.row);
  }

  const interactSection = addSection('交互效果');
  for (const schema of sortSchema(PARAM_SCHEMA.interaction)) {
    const value = bubble.getParams().interaction[schema.key];
    const ctrl = createSliderRow(schema, value, (v) => {
      bubble.setParam('interaction', schema.key, v);
      if (schema.key === 'springStiffness') refreshLinkedUI();
      persist();
    });
    controls.interaction[schema.key] = ctrl;
    interactSection.appendChild(ctrl.row);
  }

  autoToggle = createToggleRow('自动阻尼联动', bubble.getParams().interaction.autoDamping, (on) => {
    bubble.setParam('interaction', 'autoDamping', on);
    refreshLinkedUI();
    persist();
  });
  interactSection.appendChild(autoToggle.row);

  const resetBtn = createActionButton('恢复默认', 'panel-reset');
  resetBtn.addEventListener('click', async () => {
    clearSavedParams();
    await applyParams(structuredClone(DEFAULT_PARAMS));
    setFileStatus('已恢复默认参数');
  });
  panel.appendChild(resetBtn);

  refreshLinkedUI();
  return panel;
}