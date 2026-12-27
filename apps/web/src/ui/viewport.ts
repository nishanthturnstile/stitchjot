import { useEffect } from "react";

// Chrome can resize the layout itself. WebKit may shrink only the visual
// viewport, leaving no scroll range to lift the last input above the keyboard.
export function useKeyboardClearance() {
	useEffect(() => {
		const viewport = window.visualViewport;
		if (!viewport) return;
		const root = document.documentElement;
		let frame = 0;
		let settled = 0;
		let lastSize = "";

		function update() {
			const field = document.activeElement;
			if (
				!viewport ||
				Math.abs(viewport.scale - 1) > 0.01 ||
				!(field instanceof HTMLElement) ||
				field.closest("dialog.body-book[open]") ||
				!field.matches('input, textarea, select, [contenteditable="true"]')
			) {
				root.style.removeProperty("--keyboard-overlap");
				return;
			}
			const overlap = Math.max(0, root.clientHeight - viewport.height);
			if (overlap < 1) {
				root.style.removeProperty("--keyboard-overlap");
				if (!field.closest("[data-reveal-focus]")) return;
			} else {
				root.style.setProperty("--keyboard-overlap", overlap + "px");
			}
			const rect = field.getBoundingClientRect();
			// At unit scale iOS standalone can report scrollY as offsetTop after
			// rotation. The rect already reflects that scroll; do not subtract twice.
			if (rect.bottom > viewport.height - 8 || rect.top < 8) {
				window.scrollBy({
					top: rect.top - Math.max(8, (viewport.height - rect.height) / 2),
					behavior: "instant",
				});
			}
		}
		function schedule() {
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(update);
			// Native focus panning may finish after the last size change.
			clearTimeout(settled);
			settled = window.setTimeout(update, 450);
		}
		function resize() {
			if (!viewport) return;
			// Safari can emit resize on every pan. Never chase a user's scrolling.
			const size = [
				viewport.width,
				viewport.height,
				viewport.scale,
				root.clientHeight,
			].join(":");
			if (size === lastSize) return;
			lastSize = size;
			schedule();
		}
		viewport.addEventListener("resize", resize);
		window.addEventListener("resize", resize);
		document.addEventListener("focusin", schedule);
		document.addEventListener("focusout", schedule);
		resize();
		return () => {
			cancelAnimationFrame(frame);
			clearTimeout(settled);
			viewport.removeEventListener("resize", resize);
			window.removeEventListener("resize", resize);
			document.removeEventListener("focusin", schedule);
			document.removeEventListener("focusout", schedule);
			root.style.removeProperty("--keyboard-overlap");
		};
	}, []);
}

// A history traversal can mask the form immediately after React moves focus.
// Preserve synchronous keyboard focus and only restore it if it was lost.
export function focusWhenVisible(focus: () => void) {
	focus();
	return afterWorkspaceVisible(() => {
		if (document.activeElement === document.body) focus();
	});
}

// Back/Forward can remount a list before the session check reveals it.
// Consume the return target only once the browser can actually focus it.
export function afterWorkspaceVisible(restore: () => void) {
	const layout = document.querySelector(".studio-layout");
	let observer: MutationObserver | undefined;
	let frame = requestAnimationFrame(ready);
	function ready() {
		if (!layout?.hasAttribute("hidden")) {
			restore();
			return;
		}
		observer = new MutationObserver(() => {
			observer?.disconnect();
			frame = requestAnimationFrame(ready);
		});
		observer.observe(layout, { attributes: true, attributeFilter: ["hidden"] });
	}
	return () => {
		observer?.disconnect();
		cancelAnimationFrame(frame);
	};
}
