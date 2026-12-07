'use strict';
// Showing a window again with background throttling off makes Chromium drop every mousedown on that page;
// throttling on right before showInactive() keeps clicks working (after is too late).

function showOverlay(win) {
  if (!win || win.isDestroyed()) return;
  win.webContents.setBackgroundThrottling(true);
  win.showInactive();
}

function hideOverlay(win) {
  if (!win || win.isDestroyed()) return;
  win.webContents.setBackgroundThrottling(false);
  win.hide();
}

Object.assign(exports, { showOverlay, hideOverlay });
