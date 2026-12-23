import { createPortal } from 'react-dom';

/**
 * Renders modals and drawers directly under `document.body` so ancestor
 * transforms or page-transition animations never trap `position: fixed`.
 */
export default function ModalPortal({ children }) {
  if (typeof document === 'undefined' || !document.body) {
    return children;
  }
  return createPortal(children, document.body);
}
