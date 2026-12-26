import { ArrowLeft, Copy, RefreshCw, Share2, TextSelect } from "lucide-react";
import { Fragment, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Button } from "@/ui/button";
import { lost } from "../../access/session/Workspace";
import { failureReference } from "../../clients/model";
import { orderAction, orderDeadline } from "../api";
import type { Order } from "../model";
import { slipRequest } from "./request";

function canShare(text: string) {
	try {
		return (
			window.isSecureContext &&
			typeof navigator.share === "function" &&
			(!navigator.canShare || navigator.canShare({ text }))
		);
	} catch {
		return false;
	}
}
function canCopy() {
	try {
		return typeof navigator.clipboard?.writeText === "function";
	} catch {
		return false;
	}
}
const changed =
	"The order or customer details may have changed. Review a fresh copy.";
const unavailable =
	"Couldn’t prepare the copy. Check your connection and try again.";
// A native chooser can outlive this screen. Keep only the lock across mounts.
let handingOff = false;

type Preview = { text: string; message: string; snapshot?: string };
export function CustomerCopy({
	order,
	opening,
	latest,
	refresh,
	cancel,
}: {
	order: Order;
	opening: Promise<void> | undefined;
	latest: Order | undefined;
	refresh: () => Promise<Order | undefined>;
	cancel: () => void;
}) {
	const [attempt, retry] = useState(0);
	const [preview, show] = useState<Preview>();
	const [busy, wait] = useState(false);
	const sheet = useRef<HTMLDivElement>(null);
	const recovery = useRef<HTMLParagraphElement>(null);
	const heading = useRef<HTMLHeadingElement>(null);

	const valid = useRef(false);
	const stale =
		!!preview?.snapshot &&
		(!latest || JSON.stringify(slipRequest(latest)) !== preview.snapshot);
	const text = !stale && preview?.text;
	const native = !!text && canShare(text);
	const clipboard = !!text && canCopy();
	const blocked = !!preview && !text;
	useEffect(() => {
		if (blocked) {
			recovery.current?.focus();
			recovery.current?.scrollIntoView({ block: "center" });
		}
	}, [blocked]);

	useEffect(() => {
		const controller = new AbortController();
		let request = slipRequest(order);
		let timer: number | undefined;
		valid.current = true;
		function clear(message: string) {
			valid.current = false;
			controller.abort();
			window.clearTimeout(timer);
			show({ text: "", message });
		}
		function hide() {
			flushSync(() =>
				clear("Preview cleared for privacy. Review a fresh copy."),
			);
		}
		function visibility() {
			if (document.hidden) hide();
		}
		function offline() {
			clear(unavailable);
		}
		async function prepare(first: boolean) {
			if (!navigator.onLine) return offline();
			if (document.hidden) return clear(changed);
			try {
				// Let the route's session check finish before starting the
				// cancellable read. Losing the connection here can then be retried.
				if (first && !attempt) await opening;
				if (controller.signal.aborted) return;
				if (first && attempt) {
					const current = await refresh();
					if (controller.signal.aborted) return;
					if (!current) return clear(unavailable);
					request = slipRequest(current);
				}
				const result = await orderAction({
					data: request,
					signal: orderDeadline(controller.signal),
				});
				if (controller.signal.aborted) return;
				if (result.status === "denied") {
					clear(changed);
					lost();
					return;
				}
				if (result.status === "unavailable")
					return clear(unavailable + failureReference(result.requestId));
				if (result.status !== "prepared" || !result.text) return clear(changed);
				if (first)
					show({
						text: result.text,
						message: "",
						snapshot: JSON.stringify(request),
					});
				timer = window.setTimeout(() => void prepare(false), 10000);
			} catch {
				if (!controller.signal.aborted) clear(unavailable);
			}
		}
		window.addEventListener("offline", offline);
		window.addEventListener("pagehide", hide);
		document.addEventListener("visibilitychange", visibility);
		const channel =
			"BroadcastChannel" in window
				? new BroadcastChannel("stitch-clients")
				: null;
		if (channel) channel.onmessage = () => clear(changed);
		void prepare(true);
		return () => {
			controller.abort();
			valid.current = false;
			channel?.close();
			window.clearTimeout(timer);
			window.removeEventListener("offline", offline);
			window.removeEventListener("pagehide", hide);
			document.removeEventListener("visibilitychange", visibility);
		};
	}, [attempt]);
	useEffect(() => {
		if (stale) {
			valid.current = false;
			show({ text: "", message: changed });
		}
	}, [stale]);
	// A drag can start outside the paper, and Select All on entry starts at
	// the document. Neither copy event necessarily bubbles through the sheet.
	useEffect(() => {
		if (!text) return;
		function copy(event: ClipboardEvent) {
			const node = sheet.current;
			const selection = window.getSelection();
			if (!node || !selection?.rangeCount || selection.isCollapsed) return;
			const range = selection.getRangeAt(0).cloneRange();
			if (!range.intersectsNode(node)) return;
			event.preventDefault();
			if (!valid.current || document.hidden || !navigator.onLine) return;
			// Preserve partial selection without including any surrounding UI,
			// HTML, or the browser's private source URL.
			if (!node.contains(range.startContainer)) range.setStart(node, 0);
			if (!node.contains(range.endContainer))
				range.setEnd(node, node.childNodes.length);
			event.clipboardData?.setData("text/plain", range.toString());
		}
		document.addEventListener("copy", copy, true);
		return () => document.removeEventListener("copy", copy, true);
	}, [text]);
	function select(denied = false) {
		if (
			!sheet.current ||
			!valid.current ||
			!navigator.onLine ||
			document.hidden
		)
			return;

		sheet.current.focus({ preventScroll: true });
		const range = document.createRange();
		range.selectNodeContents(sheet.current);
		const selection = window.getSelection();
		selection?.removeAllRanges();
		selection?.addRange(range);
		// On a short viewport the controls can sit a full screen below
		// the message. Reveal the selection without jumping past the feedback.
		const bottom = sheet.current.getBoundingClientRect().bottom;
		if (bottom < 64) window.scrollBy({ top: bottom - 64, behavior: "instant" });
		const selected = selection?.toString() === text;
		announce(
			(denied ? "Couldn’t use the clipboard. " : "") +
				(selected
					? "Text selected. Choose Copy on your device."
					: "Select the message by hand, then choose Copy."),
		);
	}
	function announce(message: string) {
		show((p) => (p?.text ? { ...p, message } : p));
	}
	async function send(share: boolean) {
		if (
			!text ||
			!valid.current ||
			document.hidden ||
			!navigator.onLine ||
			document.body.hidden
		)
			return;
		if (handingOff) return announce("Finish the current share or copy first.");
		handingOff = true;
		wait(true);
		try {
			if (share) {
				announce("Choose an app and recipient on your device.");
				await navigator.share({ text });
				announce("Share request finished. Check the chat to confirm sending.");
			} else {
				announce("Copying text…");
				await navigator.clipboard.writeText(text);
				announce("Text copied. Paste it in the intended chat.");
			}
		} catch (e) {
			if (share)
				announce(
					e instanceof DOMException && e.name === "AbortError"
						? "Sharing cancelled or no app available."
						: clipboard
							? "Couldn’t share. Try Copy text."
							: "Couldn’t share. Try Select text.",
				);
			else {
				select(true);
			}
		} finally {
			handingOff = false;
			wait(false);
		}
	}
	function refreshCopy() {
		show(undefined);
		retry((n) => n + 1);
		window.scrollTo(0, 0);
		heading.current?.focus({ preventScroll: true });
	}
	return (
		<div className="customer-copy">
			<div className="copy-navigation">
				<Button variant="ghost" onClick={cancel}>
					<ArrowLeft aria-hidden data-icon="inline-start" />
					Back to order
				</Button>
				{text && (
					<Button variant="ghost" disabled={busy} onClick={refreshCopy}>
						<RefreshCw aria-hidden data-icon="inline-start" />
						Refresh copy
					</Button>
				)}
			</div>
			<div className="copy-heading">
				<h1 ref={heading} tabIndex={-1}>
					Customer copy
				</h1>
				<p className="client-hint">
					Whole order · #{order.id.slice(0, 8)} · For the booking contact
				</p>
			</div>
			{!text ? (
				<div className="client-paper">
					<p ref={recovery} tabIndex={-1} role="status" aria-atomic="true">
						{!preview
							? "Preparing customer copy…"
							: stale
								? changed
								: preview.message}
					</p>
					{blocked && (
						<Button disabled={busy} onClick={refreshCopy}>
							<RefreshCw aria-hidden data-icon="inline-start" />
							Prepare again
						</Button>
					)}
				</div>
			) : (
				<>
					<div
						className="slip-text workshop-value"
						ref={sheet}
						tabIndex={0}
						role="region"
						aria-label="Message to share"
						aria-describedby="copy-guidance"
						onKeyDown={(event) => {
							if (
								(event.metaKey || event.ctrlKey) &&
								event.key.toLowerCase() === "a"
							) {
								event.preventDefault();
								select();
							}
						}}
					>
						{text.split("\n").map((line, i) => (
							<Fragment key={i}>
								{i > 0 && "\n"}
								{i === 2 ? (
									<strong className="copy-balance">{line}</strong>
								) : i === 0 ||
								  /^([0-9]+\. |Set |Items |Payment details)/.test(line) ? (
									<strong>{line}</strong>
								) : (
									line
								)}
							</Fragment>
						))}
					</div>
					<p className="client-hint" id="copy-guidance">
						Check names and dates. Only the message above is shared. Custom
						details may be omitted. You can’t recall a shared or copied message.
					</p>
					<div className="copy-handoff">
						<p role="status" aria-atomic="true">
							{preview.message ||
								(native
									? "Choose an app, then check the recipient."
									: clipboard
										? "Device sharing unavailable. Paste the copy in the right chat."
										: "Select the message, then use Copy on your device.")}
						</p>
						<div className="copy-actions">
							{native && (
								<Button disabled={busy} onClick={() => void send(true)}>
									<Share2 aria-hidden data-icon="inline-start" />
									Share via…
								</Button>
							)}
							{clipboard && (
								<Button
									disabled={busy}
									variant={native ? "outline" : "default"}
									onClick={() => void send(false)}
								>
									<Copy aria-hidden data-icon="inline-start" />
									Copy text
								</Button>
							)}
							<Button
								disabled={busy}
								variant={native || clipboard ? "ghost" : "default"}
								onClick={() => select()}
							>
								<TextSelect aria-hidden data-icon="inline-start" />
								Select text
							</Button>
						</div>
					</div>
				</>
			)}
		</div>
	);
}
