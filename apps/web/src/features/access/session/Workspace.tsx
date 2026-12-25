import { flushSync } from "react-dom";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Outlet } from "@tanstack/react-router";
import { LogOut } from "lucide-react";
import { Button } from "@/ui/button";
import { auth } from "./client";
import { read, settings } from "../../studio/workspace/api";
import { Brand } from "@/ui/Brand";
import { Navigation } from "./Navigation";
const pending = "pending-unit";
function clear() {
	sessionStorage.removeItem(pending);
	sessionStorage.removeItem("pending-studio");
	document.body.hidden = true;
	location.replace("/sign-in");
}
export function lost() {
	localStorage.setItem("signed-out", crypto.randomUUID());
	clear();
}
export function Workspace({ entry, ready }: { entry: string; ready: boolean }) {
	const query = useQueryClient();
	const [locked, lock] = useState(localStorage.getItem("signing-out") !== null);
	const [waiting, wait] = useState(false);
	const [blocked, block] = useState(false);
	async function logout() {
		lock(true);
		wait(true);
		query.clear();
		sessionStorage.removeItem(pending);
		sessionStorage.removeItem("pending-studio");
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
			sessionStorage.removeItem(pending);
			sessionStorage.removeItem("pending-studio");
		}
		if ("serviceWorker" in navigator && import.meta.env.PROD)
			void navigator.serviceWorker.register("/sw.js");
		let revision = 0;
		function hide() {
			document.body.hidden = true;
			revision++;
		}
		async function resume() {
			hide();
			const ticket = revision;
			if (document.hidden) return;
			if (!locked && entry !== "unavailable") {
				const fresh = await read().catch(() => null);
				if (ticket !== revision) return;
				if (!fresh || fresh.status === "unavailable") {
					flushSync(() => block(true));
					document.body.hidden = false;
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
			document.body.hidden = false;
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
		window.addEventListener("storage", storage);
		window.addEventListener("pagehide", hide);
		window.addEventListener("pageshow", restore);
		document.addEventListener("visibilitychange", resume);
		return () => {
			revision++;
			window.removeEventListener("storage", storage);
			window.removeEventListener("pagehide", hide);
			window.removeEventListener("pageshow", restore);
			document.removeEventListener("visibilitychange", resume);
		};
	}, [entry, locked, query, ready]);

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
				hidden={blocked}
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
