import { flushSync } from "react-dom";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { pendingSheet } from "../recovery/pending";
import { Outlet, useRouter } from "@tanstack/react-router";
import { LogOut } from "lucide-react";
import { Button } from "@/ui/button";
import { auth } from "./client";
import { read, settings } from "../../studio/workspace/api";
import { subscribeToOverview } from "../../overview/updates";
import { Brand } from "@/ui/Brand";
import { Navigation } from "./Navigation";
import { pendingErasure } from "../../clients/privacy/request";
import { erasureQueue } from "../../clients/privacy/api";
import { ErasureRecovery } from "../../clients/privacy/Privacy";
import { announceErasure, erasureUpdateKey } from "../../clients/privacy/updates";
import { WorkspaceVisible } from "./visibility";

const pending = "pending-unit";

function discardPrivateQueries(query: QueryClient, workspace: string) {
	const filter = {
		queryKey: [workspace],
		predicate: ({ queryKey }: { queryKey: readonly unknown[] }) =>
			queryKey[1] !== "erasure-status",
	};
	void query.cancelQueries(filter);
	query.removeQueries(filter);
}

function AccessRetry({
	message,
	label,
	retry,
	children,
}: {
	message: string;
	label: string;
	retry: () => void;
	children?: ReactNode;
}) {
	const button = useRef<HTMLButtonElement>(null);
	useLayoutEffect(() => {
		button.current?.focus();
	}, []);
	return (
		<main className="access-page">
			<section className="space-y-3">
				<p role="status">{message}</p>
				<Button ref={button} onClick={retry}>{label}</Button>
				{children}
			</section>
		</main>
	);
}

function clear() {
	pendingSheet.clear();
	sessionStorage.removeItem(pending);
	sessionStorage.removeItem("pending-studio");
	sessionStorage.removeItem("pending-client");
	sessionStorage.removeItem("pending-order");
	sessionStorage.removeItem(pendingErasure);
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
	const [recovered, acknowledgeRecovery] = useState(false);
	const [viewedRedactions, viewRedactions] = useState<string>();
	const [refresh, setRefresh] = useState<"idle" | "checking" | "failed">("idle");
	const privacy = useQuery(erasureQueue(entry, ready && !locked));
	const recovery = privacy.data?.status === "available" ? privacy.data : undefined;
	const outdated = recovery !== undefined && viewedRedactions !== undefined &&
		recovery.redactions !== viewedRedactions;
	const discardView = outdated || refresh !== "idle" || !!recovery?.fenced;
	useLayoutEffect(() => {
		if (!recovery || viewedRedactions !== undefined) return;
		discardPrivateQueries(query, entry);
		viewRedactions(recovery.redactions);
	}, [entry, query, recovery, viewedRedactions]);
	useLayoutEffect(() => {
		if (discardView) discardPrivateQueries(query, entry);
	}, [discardView, query, entry]);

	useEffect(() => {
		if (refresh !== "checking" || !ready || locked) return;
		let current = true;
		const options = erasureQueue(entry);
		void query.cancelQueries({ queryKey: options.queryKey }).then(async () => {
			if (!current) return;
			const status = await query.fetchQuery(options).catch(() => null);
			if (!current) return;
			if (status?.status !== "available") {
				setRefresh("failed");
				return;
			}
			discardPrivateQueries(query, entry);
			viewRedactions(status.redactions);
			setRefresh("idle");
		});
		return () => { current = false; };
	}, [entry, locked, query, ready, refresh]);

	useEffect(() => {
		if (recovery?.fenced) acknowledgeRecovery(false);
	}, [recovery?.fenced]);
	useEffect(() => {
		if (!locked && privacy.data?.status === "denied") {
			query.clear();
			lost();
		}
	}, [locked, privacy.data?.status, query]);

	function finishRecovery() {
		announceErasure(entry, "done");
	}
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
		sessionStorage.removeItem(pendingErasure);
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
			sessionStorage.removeItem(pendingErasure);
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
				if (ready) {
					const options = erasureQueue(entry);
					await query.cancelQueries({ queryKey: options.queryKey });
					if (ticket !== revision) return;
					const status = await query.fetchQuery(options).catch(() => null);
					if (ticket !== revision) return;
					if (!status || status.status === "denied") {
						block(true);
						mask(false);
						return;
					}
				}
			}
			block(false);
			mask(false);
		}
		function storage(e: StorageEvent) {
			if (e.key === erasureUpdateKey(entry)) void resume();
			if (
				e.key === "signed-in" ||
				e.key === "signed-out" ||
				e.key === "signing-out"
			) {
				query.clear();
				clear();
			}
		}
		function localErasure(event: Event) {
			const status = (event as CustomEvent<"done" | "pending" | "uncertain">).detail;
			if (status === "uncertain") {
				void resume();
				return;
			}
			acknowledgeRecovery(status === "done");
			setRefresh("checking");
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
			void resume();
		});
		window.addEventListener("popstate", historyChange);
		window.addEventListener("storage", storage);
		window.addEventListener(erasureUpdateKey(entry), localErasure);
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
			window.removeEventListener(erasureUpdateKey(entry), localErasure);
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
	const visible = !blocked && !masked;
	const previousErasure = recovery && sessionStorage.getItem(pendingErasure);
	return (
		<>
			{blocked && (
				<AccessRetry
					message="Couldn’t check your session. Your edit is still here."
					label="Retry"
					retry={() => document.dispatchEvent(new Event("visibilitychange"))}
				/>
			)}
			<div
				hidden={!visible}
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
				{ready && !recovery ? (
					<main className="access-page">
						<section>
							{privacy.isPending ? "Checking private records…" : (
								<>
									<p>Couldn’t check erasure status.</p>
									<Button onClick={() => void privacy.refetch()}>Retry</Button>
								</>
							)}
						</section>
					</main>
				) : recovery?.fenced ? (
					<main className="access-page">
						<section>
							<p>Private records are paused until the confirmed erasure is applied.</p>
							<ErasureRecovery initial="pending" confirmedCommand={recovery.commands[0]} onChanged={finishRecovery} />
						</section>
					</main>
				) : refresh === "failed" ? (
					<AccessRetry
						message="Couldn’t refresh private records after erasure."
						label="Retry"
						retry={() => setRefresh("checking")}
					/>
				) : refresh === "checking" || (ready && viewedRedactions === undefined) ? (
					<main className="access-page"><section role="status">Refreshing private records…</section></main>
				) : outdated ? (
					<AccessRetry
						message="An erasure changed the workspace. The previous screen closed to protect private records."
						label="Open refreshed workspace"
						retry={() => setRefresh("checking")}
					>
						{previousErasure && (
							<ErasureRecovery
								initial={recovery.commands.includes(previousErasure) ? "pending" : undefined}
								onChanged={finishRecovery}
							/>
						)}
					</AccessRetry>
				) : (
					<>
						{recovered && <p role="status">Erasure complete. Private records are available again.</p>}
						<WorkspaceVisible.Provider value={visible}>
							<Outlet />
						</WorkspaceVisible.Provider>
					</>
				)}
			</div>
		</>
	);
}
