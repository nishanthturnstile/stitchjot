import { flushSync } from "react-dom";
import { useLayoutEffect, useRef, useState } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/ui/button";
import { checkSheet } from "./api";
import type { Sheet } from "./model";
import { lost } from "../session/Workspace";

export const hiddenNotice =
	"Codes hidden for privacy. If you didn’t save them, replace them in Settings.";
const staleNotice =
	"These codes are no longer active. Use the latest sheet or replace it in Settings.";

// A late response must not open a fresh sheet after the owner left the page.
export function watchDisclosure() {
	let left = document.hidden;
	const hide = () => {
		left = true;
	};
	const visibility = () => {
		if (document.hidden) hide();
	};
	document.addEventListener("visibilitychange", visibility);
	window.addEventListener("pagehide", hide);
	return {
		get interrupted() {
			return left || document.hidden;
		},
		stop() {
			document.removeEventListener("visibilitychange", visibility);
			window.removeEventListener("pagehide", hide);
		},
	};
}

export function CodeSheet({
	sheet: { codes, generation },
	done,
	recovered = false,
}: {
	sheet: Sheet;
	done: (notice: string) => void;
	recovered?: boolean;
}) {
	const heading = useRef<HTMLHeadingElement>(null);
	const printFallback = useRef<number | undefined>(undefined);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [printReady, allowPrint] = useState(false);
	const printing = useRef(false);
	const active = useRef(true);
	const close = useRef(done);
	useLayoutEffect(() => {
		close.current = done;
	});
	async function validate() {
		const result = await checkSheet({
			data: { generation, recovered },
			signal: AbortSignal.timeout(8000),
		}).catch(() => "unavailable");
		if (!active.current || document.hidden) return false;
		if (result === "current") return true;
		if (result === "denied") lost();
		else if (result === "replaced") close.current(staleNotice);
		else setError("Couldn’t check these codes. Reconnect before printing.");
		return false;
	}
	const check = useRef(validate);
	useLayoutEffect(() => {
		check.current = validate;
	});
	useLayoutEffect(() => {
		active.current = true;
		heading.current?.focus();
		let timeout: number;
		let pending = false;
		function hide() {
			if (!active.current) return;
			active.current = false;
			flushSync(() => close.current(hiddenNotice));
		}
		function touch() {
			window.clearTimeout(timeout);
			timeout = window.setTimeout(hide, 120000);
		}
		function visibility() {
			if (document.hidden && !printing.current) hide();
		}
		function afterPrint() {
			window.clearTimeout(printFallback.current);
			printing.current = false;
			allowPrint(false);
			if (document.hidden) hide();
		}
		async function refresh() {
			if (pending || printing.current || document.hidden || !active.current)
				return;
			pending = true;
			await check.current();
			pending = false;
		}
		const poll = window.setInterval(refresh, 10000);
		touch();
		window.addEventListener("pagehide", hide);
		window.addEventListener("popstate", hide);
		window.addEventListener("afterprint", afterPrint);
		window.addEventListener("keydown", touch);
		window.addEventListener("pointerdown", touch);
		document.addEventListener("visibilitychange", visibility);
		return () => {
			active.current = false;
			window.clearInterval(poll);
			window.clearTimeout(printFallback.current);
			window.clearTimeout(timeout);
			window.removeEventListener("pagehide", hide);
			window.removeEventListener("popstate", hide);
			window.removeEventListener("afterprint", afterPrint);
			window.removeEventListener("keydown", touch);
			window.removeEventListener("pointerdown", touch);
			document.removeEventListener("visibilitychange", visibility);
		};
	}, []);
	async function print() {
		setBusy(true);
		setError("");
		try {
			if (!(await validate()) || !active.current) return;
			printing.current = true;
			flushSync(() => allowPrint(true));
			window.print();
			// Some engines return before opening their native preview. Never leave
			// the print stylesheet unlocked if afterprint is missing.
			if (printing.current)
				printFallback.current = window.setTimeout(() => {
					printing.current = false;
					allowPrint(false);
					if (document.hidden && active.current) close.current(hiddenNotice);
				}, 1500);
		} catch {
			printing.current = false;
			allowPrint(false);
			setError("Printing didn’t open. Try again.");
		} finally {
			setBusy(false);
			if (document.hidden && active.current) close.current(hiddenNotice);
		}
	}
	return (
		<div className="code-sheet" data-print-ready={printReady}>
			<h2 tabIndex={-1} ref={heading}>
				{recovered ? "Password changed" : "Your new recovery codes"}
			</h2>
			<p aria-live="polite">
				{recovered ? "All devices are signed out. " : ""}Print or save these
				codes now. They disappear when you leave or after two minutes without
				activity.
			</p>
			<article className="print-codes" aria-label="Printable recovery codes">
				<h3>StitchJot recovery codes</h3>
				<p>
					Keep this sheet private. Use one code with your email under Forgot
					password. Using one cancels the whole sheet.
				</p>
				<ul>
					{codes.map((c, i) => (
						<li key={i}>
							<code>{c}</code>
						</li>
					))}
				</ul>
				<p>
					Issued {new Date().toLocaleDateString()}. Valid for one year unless
					replaced.
				</p>
			</article>
			{error && <p role="alert">{error}</p>}
			<Button disabled={busy} onClick={print}>
				<Printer aria-hidden />
				{busy ? "Checking codes…" : "Print or save as PDF"}
			</Button>
			<Button variant="outline" onClick={() => done("")}>
				{recovered ? "Return to sign in" : "Close and hide codes"}
			</Button>
		</div>
	);
}
