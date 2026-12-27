// A control that leaves the page while it holds the focus drops it on the body, and a keyboard
// user is back at the top. These hand it on instead. Focus held anywhere else is never touched.

// Call this from the cleanup of a ref on such a control, or on the element around it:
//   ref={(element) => () => { handOnFocus(element, handOn); }}
// React detaches a ref before it removes the nodes, the last moment the focus can still be seen
// there; `handOn` runs once the new content is in place. A ref also detaches on an ordinary
// re-render, hence the check that the focused node is really gone.
export function handOnFocus(element: HTMLElement | null, handOn: () => void): void {
  const focused = document.activeElement;
  if (focused !== null && element?.contains(focused) === true) {
    queueMicrotask(() => {
      if (!focused.isConnected) {
        handOn();
      }
    });
  }
}

// Focuses the link of the list item at `index`. Says whether there was one.
export function focusItem(list: HTMLElement | null, index: number): boolean {
  const link = list?.children[index]?.querySelector('a');
  link?.focus();
  return Boolean(link);
}
