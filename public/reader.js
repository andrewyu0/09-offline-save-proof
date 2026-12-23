const size = document.querySelector('#size');
const story = document.querySelector('#story');
const connection = document.querySelector('#connection');
const save = document.querySelector('#save');
const label = save.querySelector('span');
const statusLine = document.querySelector('#status');

function resizeText() {
  story.style.fontSize = size.value + 'px';
  size.setAttribute('aria-valuetext', size.value + ' pixels');
}

function showConnection() {
  connection.textContent = navigator.onLine ? 'Online' : 'Offline';
  connection.classList.toggle('offline', !navigator.onLine);
}

size.addEventListener('input', resizeText);
resizeText();
window.addEventListener('online', showConnection);
window.addEventListener('offline', showConnection);
showConnection();

function askWorker(worker, action) {
  return new Promise((resolve, reject) => {
    const { port1, port2 } = new MessageChannel();
    const timeout = setTimeout(() => {
      port1.close();
      reject(new Error('No response from the service worker'));
    }, 30000);
    port1.onmessage = event => {
      clearTimeout(timeout);
      port1.close();
      resolve(event.data.saved === true);
    };
    worker.postMessage(action, [port2]);
  });
}

async function updateSave(action) {
  const saving = action === 'save';
  save.disabled = true;
  save.classList.remove('saved');
  label.textContent = saving ? 'Saving…' : 'Save offline';
  statusLine.textContent = '';

  try {
    const registration = await navigator.serviceWorker.register('./sw.js');
    await navigator.serviceWorker.ready;
    const saved = await askWorker(registration.active, action);
    if (saved) {
      label.textContent = 'Saved';
      save.classList.add('saved');
      return;
    }
    if (saving) {
      label.textContent = 'Try again';
      statusLine.textContent = 'Couldn’t save every file. Check your connection and try again.';
    }
    save.disabled = false;
  } catch {
    label.textContent = 'Try again';
    save.disabled = !('serviceWorker' in navigator);
    statusLine.textContent = 'Offline saving is unavailable in this browser or on this connection.';
  }
}

save.addEventListener('click', () => updateSave('save'));
window.addEventListener('pageshow', () => updateSave('status'));
