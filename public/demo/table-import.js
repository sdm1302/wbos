const tableExtensions = 'xlsx xls xlsm xlsb ods fods numbers csv tsv tab txt psv json html htm xml dbf dif slk sylk'.split(' ');
let tableWorker;
let tableTimer;

function stopTableReader() {
  clearTimeout(tableTimer);
  tableWorker?.terminate();
  tableWorker = undefined;
}

function resetTableMapping() {
  csvRows = [];
  importPlan = null;
  $('column-map').replaceChildren();
  $('save').disabled = true;
}

function watchTableReader() {
  clearTimeout(tableTimer);
  tableTimer = setTimeout(() => {
    stopTableReader();
    resetTableMapping();
    $('err').textContent = 'Reading took too long. Try saving a smaller copy with just the contacts sheet.';
  },20000);
}

async function openTableFile(file) {
  stopTableReader();
  resetTableMapping();
  $('sheet-choice').replaceChildren();
  $('err').textContent = '';
  if (!file) return;
  const extension = file.name.split('.').pop().toLowerCase();
  if (!tableExtensions.includes(extension)) throw Error('Unsupported format. Choose a spreadsheet or export the table as XLSX, CSV or TSV.');
  if (!file.size || file.size > 10 * 1024 * 1024) throw Error('Choose a non-empty file up to 10 MB.');
  const worker = new Worker('table-worker.js');
  tableWorker = worker;
  worker.onerror = () => {
    if (worker !== tableWorker) return;
    stopTableReader();
    resetTableMapping();
    $('err').textContent = 'The spreadsheet reader could not open this file. Try again or export a fresh copy.';
  };
  worker.onmessage = ({data:result}) => {
    if (worker !== tableWorker || !$('sheet-choice')) return;
    clearTimeout(tableTimer);
    if (result.sheets) {
      if (result.sheets.length > 1) $('sheet-choice').innerHTML = field('Worksheet','import_sheet',result.sheets[0],'',opts(result.sheets));
      watchTableReader();
    } else if (result.error) {
      resetTableMapping();
      $('err').textContent = result.error;
    } else {
      csvRows = result.rows;
      $('err').textContent = '';
      mapCsv();
    }
  };
  $('err').textContent = 'Reading table…';
  watchTableReader();
  const buffer = await file.arrayBuffer();
  if (worker === tableWorker) worker.postMessage({buffer,extension},[buffer]);
}
