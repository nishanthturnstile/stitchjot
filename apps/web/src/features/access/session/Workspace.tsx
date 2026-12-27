import { flushSync } from "react-dom";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { pendingSheet } from "../recovery/pending";
import { Outlet, useRouter } from "@tanstack/react-router";
import { LogOut } from "lucide-react";
import { Button } from "@/ui/button";
import { auth } from "./client";
import { read, settings } from "../../studio/workspace/api";
import { subscribeToOverview } from "../../overview/updates";
import { Brand } from "@/ui/Brand";
import { Navigation } from "./Navigation";
const pending = "pending-unit";
function clear() {
	pendingSheet.clear();
	sessionStorage.removeItem(pending);
	sessionStorage.removeItem("pending-studio");
	sessionStorage.removeItem("pending-client");
	sessionStorage.removeItem("pending-order");
	document.body.hidden = true;
	location.replace("/sign-in");
}
export function lost() {
	localStorage.setItem("signed-out", crypto.randomUUID());
	clear();
}
export function Workspace({ entry, ready }: { entry: string; ready: boolean }) {
	const router = useRouter();
	const query = useQueryClient();
	const [masked, mask] = useState(false);
	const [locked, lock] = useState(localStorage.getItem("signing-out") !== null);
	const [waiting, wait] = useState(false);
	const [blocked, block] = useState(false);
	useEffect(() => {
		if (ready && !locked) return subscribeToOverview(query, entry);
	}, [entry, locked, query, ready]);
	async function logout() {
		lock(true);
		wait(true);
		query.clear();
		pendingSheet.clear();
		sessionStorage.removeItem(pending);
		sessionStorage.removeItem("pending-studio");
		sessionStorage.removeItem("pending-client");
		sessionStorage.removeItem("pending-order");
		localStorage.setItem("signing-out", "1");
		try {
			const result = await auth.signOut();
			if (result.error) throw Error();
			localStorage.removeItem("signing-out");
			lost();
		} catch {
			wait(false);
		}
	}
	useEffect(() => {
		if (entry === "denied") {
			pendingSheet.clear();
			sessionStorage.removeItem(pending);
			sessionStorage.removeItem("pending-studio");
			sessionStorage.removeItem("pending-client");
			sessionStorage.removeItem("pending-order");
		}
		if ("serviceWorker" in navigator && import.meta.env.PROD)
			void navigator.serviceWorker.register("/sw.js");
		let revision = 0;
		let navigation: number | undefined;
		function hide() {
			window.clearTimeout(navigation);
			navigation = undefined;
			flushSync(() => mask(true));
			revision++;
		}
		async function resume() {
			hide();
			const ticket = revision;
			if (document.hidden) return;
			if (!locked && entry !== "unavailable") {
				const fresh = await read({ signal: AbortSignal.timeout(10000) }).catch(
					() => null,
				);
				if (ticket !== revision) return;
				if (!fresh || fresh.status === "unavailable") {
					flushSync(() => block(true));
					mask(false);
					return;
				}
				if (fresh.status === "denied" && entry !== "denied") {
					query.clear();
					lost();
					return;
				}
				if (
					"current" in fresh &&
					(fresh.current.workspace !== entry ||
						fresh.current.onboarded !== ready)
				) {
					query.clear();
					clear();
					return;
				}
				if ("current" in fresh)
					query.setQueryData(settings(entry).queryKey, fresh);
			}
			block(false);
			mask(false);
		}
		function storage(e: StorageEvent) {
			if (
				e.key === "signed-in" ||
				e.key === "signed-out" ||
				e.key === "signing-out"
			) {
				query.clear();
				clear();
			}
		}
		function restore(e: PageTransitionEvent) {
			if (e.persisted) void resume();
		}

		// Remote session revocation cannot send a storage event. Check only
		// while visible, without reloading workspace data or dropping edits.
		let checking = false;
		async function checkSession() {
			if (
				checking ||
				locked ||
				document.hidden ||
				entry === "denied" ||
				entry === "unavailable"
			)
				return;
			const ticket = revision;
			checking = true;
			try {
				const response = await fetch("/api/auth/get-session", {
					cache: "no-store",
					signal: AbortSignal.timeout(8000),
				});
				if (
					response.ok &&
					(await response.json()) === null &&
					ticket === revision
				) {
					query.clear();
					lost();
				}
			} catch {
				// A failed probe isn't proof of logout. Resume and navigation still fail closed.
			} finally {
				checking = false;
			}
		}
		const timer = window.setInterval(checkSession, 15000);
		// Router already rechecks access in beforeLoad on Back/Forward. Keep
		// the mask on this keyed layout, never on the next route's document.
		function historyChange() {
			hide();
			if (document.hidden) return;
			navigation = window.setTimeout(() => {
				navigation = undefined;
				block(true);
				mask(false);
			}, 12000);
		}
		const unsubscribe = router.subscribe("onResolved", () => {
			if (navigation === undefined || document.hidden) return;
			window.clearTimeout(navigation);
			navigation = undefined;
			block(false);
			mask(false);
		});
		window.addEventListener("popstate", historyChange);
		window.addEventListener("storage", storage);
		window.addEventListener("pagehide", hide);
		window.addEventListener("pageshow", restore);
		document.addEventListener("visibilitychange", resume);
		return () => {
			revision++;
			window.clearInterval(timer);
			window.clearTimeout(navigation);
			unsubscribe();
			window.removeEventListener("popstate", historyChange);
			window.removeEventListener("storage", storage);
			window.removeEventListener("pagehide", hide);
			window.removeEventListener("pageshow", restore);
			document.removeEventListener("visibilitychange", resume);
		};
	}, [entry, locked, query, ready, router]);

	if (locked)
		return (
			<main className="access-page">
				<section>
					{waiting ? (
						"Signing out…"
					) : (
						<>
							<p>Sign-out not confirmed.</p>
							<Button onClick={logout}>Retry sign-out</Button>
						</>
					)}
				</section>
			</main>
		);
	if (entry === "unavailable")
		return (
			<main className="access-page">
				<section>
					<p>Couldn’t open your workspace.</p>
					<Button onClick={() => location.reload()}>Retry</Button>
				</section>
			</main>
		);
	return (
		<>
			{blocked && (
				<main className="access-page">
					<section>
						<p>Couldn’t check your session. Your edit is still here.</p>
						<Button
							onClick={() =>
								document.dispatchEvent(new Event("visibilitychange"))
							}
						>
							Retry
						</Button>
					</section>
				</main>
			)}
			<div
				hidden={blocked || masked}
				className={ready ? "studio-layout" : "entry-layout"}
			>
				{entry !== "denied" && (
					<header className="account-header">
						<Brand />
						<Button variant="ghost" onClick={logout}>
							<LogOut />
							Sign out
						</Button>
					</header>
				)}
				{ready && <Navigation />}
				<Outlet />
			</div>
		</>
	);
}
