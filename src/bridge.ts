/** Lets one room hand files to the Studio (for example an edited photo) even if the Studio hasn't opened yet. */
type Listener = (files: File[]) => void;

let inbox: File[] = [];
let listener: Listener | null = null;

export function sendToStudio(files: File[]) {
  if (listener) listener(files);
  else inbox.push(...files);
  location.hash = "#/studio";
}

export function subscribeStudio(l: Listener) {
  listener = l;
  if (inbox.length) {
    const pending = inbox;
    inbox = [];
    l(pending);
  }
  return () => { if (listener === l) listener = null; };
}
