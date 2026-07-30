window.services = {
  readCapture() {
    return window.utools?.getCurrentPlugin()?.payload ?? "";
  },
  saveCapture(item) {
    const key = "fastflow-captures";
    const current = window.utools?.dbStorage?.getItem(key) ?? [];
    window.utools?.dbStorage?.setItem(key, [item, ...current].slice(0, 200));
  },
  notify(message) {
    window.utools?.showNotification(message);
  },
};
