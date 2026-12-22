(() => {
  const dialog = document.getElementById('qr-dialog');
  if (!dialog || typeof dialog.showModal !== 'function') return;

  // Fallback for browsers without Invoker Commands (command / commandfor).
  if (!('commandForElement' in HTMLButtonElement.prototype)) {
    const triggers = document.querySelectorAll('[command="show-modal"][commandfor="qr-dialog"]');
    for (const trigger of triggers) {
      trigger.addEventListener('click', () => {
        if (!dialog.open) dialog.showModal();
      });
    }
    const closeControls = dialog.querySelectorAll('[command="close"][commandfor="qr-dialog"]');
    for (const ctrl of closeControls) {
      ctrl.addEventListener('click', () => dialog.close());
    }
  }

  // Fallback for browsers without <dialog closedby="any"> light dismiss.
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const isOutside = (event) => {
      const rect = dialog.getBoundingClientRect();
      return (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
      );
    };
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (event) => {
      pressedOutside = isOutside(event);
    });
    dialog.addEventListener('pointerup', (event) => {
      if (pressedOutside && isOutside(event)) {
        dialog.close();
      }
      pressedOutside = false;
    });
  }

  dialog.addEventListener('close', () => {
    dialog.returnValue = '';
  });
})();
