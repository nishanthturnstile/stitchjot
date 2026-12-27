import { ProgressEditor, type ProgressTask } from "./progress/Editor";
import { pendingCut } from "../cuts/pending";
import { pendingPreparation } from "../preparation/pending";
import { pendingReceipt } from "../samples/pending";
import { PropertyEditor } from "./property/Editor";
import {
	PropertyContext,
	propertyTrigger,
	type Edit,
} from "./property/Property";
import { CustomerCopy } from "./slip/CustomerCopy";
import { PaymentEditor } from "./payment/Editor";
import { savedEntryText, type Action } from "./payment/Money";
import { QuoteEditor } from "./quote/Editor";
import { Rates } from "./quote/Rates";
import type { Scope } from "./quote/Breakdown";
import { afterWorkspaceVisible } from "@/ui/viewport";
import { overviewChanged } from "../overview/updates";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useBlocker, useRouter } from "@tanstack/react-router";
import { ArrowLeft, CircleCheck, Info } from "lucide-react";
import { Button } from "@/ui/button";
import { Alert, AlertTitle } from "@/ui/alert";
import { Spinner } from "@/ui/spinner";
import { lost } from "../access/session/Workspace";
import { useWorkspace } from "../access/session/useWorkspace";
import { clientAction } from "../clients/api";
import { failureReference } from "../clients/model";
import { Photo, sendPhoto } from "../clients/reference-photo/Photo";
import { orderAction, orderDeadline } from "./api";
import { LoadingOrders, OrderList } from "./find/OrderList";
import { Detail } from "./Detail";
import { Editor } from "./book/Editor";
import { FittingEditor, type Task as FittingTask } from "./fitting/Editor";
import type { Fitting } from "./fitting/model";
import { Hold } from "./book/Hold";
import {
	confirmReply,
	formatDay,
	caption,
	jobFor,
	type Write,
	type Order,
} from "./model";

type Attempt = {
	command: string;
	photo: boolean;
	send: () => Promise<unknown>;
	write?: Write;
	index?: number | undefined;
};
type Task = {
	property?: Edit;
	progress?: ProgressTask;
	fitting?: FittingTask;
	previousFitting?: Fitting | undefined;
	fittingPhoto?: string;
	action:
		| "property"
		| "progress"
		| "fitting"
		| "edit"
		| "review"
		| "photo"
		| "hold"
		| "price"
		| "payment"
		| "slip";
	payment?: Action;
	opening?: Promise<void>;
	scope?: Scope;
	original: Order;
	addition?: "add" | "copy" | undefined;
	index: number;
};
const key = "pending-order";
const savedLabels: Record<string, string> = {
	photo: "Photo saved",
	property: "Property saved",
	payment: "Money entry saved",
	confirm: "Price confirmed",
	estimate: "Estimate saved",
	rate: "Usual rate saved",
	book: "Order booked",
	discard: "Estimate discarded",
	progress: "Piece progress saved",
	deliver: "Handover recorded",
	cancel: "Cancellation recorded",
	repair: "Repair draft saved",
	fitting: "Fitting record saved",
	repeat: "Repeat draft saved",
};

// Native focus scrolling cannot see sticky siblings. Recheck after the first
// edit, when the unsaved indicator may add another line to the action bar.
function revealField(target: HTMLElement) {
	if (!target.matches("input, textarea, select, button, a")) return;
	requestAnimationFrame(() => {
		if (document.activeElement !== target) return;
		const footer = target
			.closest(".client-task")
			?.querySelector(".client-footer");
		if (
			!footer ||
			footer.contains(target) ||
			getComputedStyle(footer).position !== "sticky"
		)
			return;
		const field = target.closest(".client-picker") ?? target;
		const overlap =
			field.getBoundingClientRect().bottom -
			footer.getBoundingClientRect().top +
			12;
		if (overlap > 0) window.scrollBy({ top: overlap, behavior: "instant" });
	});
}
export function Orders({
	id,
	create,
	wearer,
	item,
	destination,
	open,
}: {
	id: string | undefined;
	create: boolean;
	wearer: string | undefined;
	item?: string | undefined;
	destination?: string | undefined;
	open: (id?: string) => Promise<void>;
}) {
	const { workspace, zone, unit } = useWorkspace()!;
	const cache = useQueryClient();
	const [priceSaved, setPriceSaved] = useState(false);
	const [rateKey, savedRate] = useState("");
	const [manage, manageRates] = useState(false);
	const [task, setTask] = useState<Task>();
	const [latest, compare] = useState<Order>();
	const [busy, wait] = useState(false);
	const [message, say] = useState("");
	const [saved, ack] = useState(false);
	const [paymentAck, acknowledgePayment] = useState<{
		id: string;
		version: number;
		recovered: boolean;
	}>();
	// Keep an unresolved payment or property reference across reauthentication in this tab.
	// It contains opaque IDs only and is read by the originating workspace.
	const paymentKey = "pending-payment:" + workspace;
	const propertyKey = "pending-property:" + workspace;
	const progressKey = "pending-progress:" + workspace;
	const [pending, hold] = useState(
		() =>
			sessionStorage.getItem(paymentKey) ??
			sessionStorage.getItem(propertyKey) ??
			sessionStorage.getItem(progressKey) ??
			sessionStorage.getItem(key),
	);
	const paymentPending = pending?.startsWith("payment:");
	const attempt = useRef<Attempt | null>(null);
	const dirty = useRef(false);
	const backStep = useRef<(() => boolean) | null>(null);
	const working = useRef(false);
	const origin = useRef<string | undefined>(undefined);
	const listTop = useRef(0);
	const followed = useRef<string>(undefined);
	const router = useRouter();
	const propertyResult = useRef<
		{ attribute: "record" | "supply"; value: string } | undefined
	>(undefined);
	const copyOrigin = useRef<{
		id: string;
		top: number;
		history: boolean;
	} | null>(null);
	const feedback = useRef<HTMLDivElement>(null);
	const query = useQuery({
		queryKey: [workspace, "orders", "detail", id],
		enabled: !!id,
		networkMode: "always",
		gcTime: 0,
		retry: false,
		queryFn: async ({ signal }) => {
			if (!id) throw Error();
			const r = await orderAction({
				data: { op: "open", id },
				signal: orderDeadline(signal),
			});
			if (r.status === "denied") lost();
			if (r.status !== "opened")
				throw Error(r.status === "unavailable" ? r.requestId : r.status);
			return r.order;
		},
	});
	const record = query.data;
	const savedEntry =
		record && !query.isError && paymentAck?.id === record.id
			? record.payments.find((entry) => entry.version === paymentAck.version)
			: undefined;
	const feedbackMessage = paymentAck
		? savedEntry
			? (paymentAck.recovered ? "Save confirmed" : "Money entry saved") +
				" · " +
				savedEntryText(savedEntry, record!)
			: "Money entry saved. Couldn’t load the new balance. Refresh before recording more."
		: message;
	const [choice, choose] = useState<string>();
	// A profile's “Review hold” link refers to the first held item for that
	// wearer. Keep its identity selected when the hold is later released.
	const profileItem =
		wearer &&
		(record?.items.find((i) => i.wearer === wearer && i.hold)?.item ??
			record?.items.find((i) => i.wearer === wearer)?.item);
	// After reload, bring an unresolved receipt back to its own piece.
	const initialItem =
		(item && record?.items.some((i) => i.item === item) ? item : profileItem) ||
		(!choice
			? record?.items.find(
					(i) =>
						pendingReceipt(workspace, i.item, i.articles) ||
						pendingPreparation(workspace, i.item, i.wearer) ||
						pendingCut(workspace, i.item, i.wearer),
				)?.item
			: undefined);
	const selected = Math.max(
		0,
		record?.items.findIndex(
			(i) =>
				i.item ===
				(choice && record?.items.some((i) => i.item === choice)
					? choice
					: initialItem),
		) ?? 0,
	);
	const order = record && jobFor(record, record.items[selected]!);
	const focused =
		task && jobFor(task.original, task.original.items[task.index]!);
	const compared =
		latest && focused && latest.items.find((i) => i.item === focused.item);
	const savedJob = latest && compared && jobFor(latest, compared);
	useEffect(() => {
		if (!id) choose(undefined);
		else if (initialItem) choose((current) => current ?? initialItem);
	}, [id, initialItem]);
	const locked = busy || !!pending;
	const active = task?.original.id === id ? task : undefined;
	const editing = manage || create || !!active;
	const article =
		active?.property?.action === "photo" ? active.property.article : undefined;
	const subject = article
		? order?.owners.find((o) => o.id === article.owner)
		: undefined;
	const fittingPhoto = active?.fittingPhoto;
	const photoBlocked =
		active?.action === "photo" &&
		(order?.item !== focused?.item ||
			order?.wearer !== focused?.wearer ||
			order?.minor ||
			(fittingPhoto && !order?.fittingBook?.history.some((f) => f.id === fittingPhoto)) ||
			(article &&
				(!subject ||
					subject.minor ||
					!order?.articles.some((a) => a.id === article.id && !a.returned))) ||
			order?.archived ||
			query.error?.message === "missing");
	useEffect(() => {
		if (!photoBlocked) return;
		attempt.current = null;
		dirty.current = false;
		setTask(undefined);
		say("Photo capture stopped. Check the wearer and permission.");
	}, [photoBlocked]);
	useEffect(() => {
		if (!("BroadcastChannel" in window)) return;
		const channel = new BroadcastChannel("stitch-clients");
		channel.onmessage = () => {
			void cache.invalidateQueries({ queryKey: [workspace, "orders"] });
			void cache.invalidateQueries({ queryKey: [workspace, "clients"] });
		};
		return () => channel.close();
	}, [cache, workspace]);
	function clear() {
		manageRates(false);
		setPriceSaved(false);
		dirty.current = false;
		compare(undefined);
		setTask(undefined);
		acknowledgePayment(undefined);
		ack(false);
		say("");
	}
	useBlocker({
		shouldBlockFn: ({ action }) => {
			if (working.current) return true;
			// Local steps share a URL. The customer copy has its own history entry.
			if (action === "BACK" && !pending && active?.action !== "slip") {
				if (backStep.current?.()) return true;
				if (manage || active) {
					cancel();
					return true;
				}
			}
			if (dirty.current && !confirm("Discard unsaved changes?")) return true;
			clear();
			attempt.current = null;
			return false;
		},
		enableBeforeUnload: () => dirty.current && !document.body.hidden,
	});
	useEffect(() => {
		if (id) origin.current = id;
		if (active?.action === "slip") {
			window.scrollTo(0, 0);
			document
				.querySelector<HTMLElement>(".customer-copy h1")
				?.focus({ preventScroll: true });
			return;
		}
		const from = copyOrigin.current;
		if (from && from.id !== id) copyOrigin.current = null;
		if (from && from.id === id && !active && !locked && record) {
			return afterWorkspaceVisible(() => {
				copyOrigin.current = null;
				window.scrollTo(0, from.top);
				const button = document.querySelector<HTMLElement>(
					'[data-return="slip"]:enabled',
				);
				const target =
					button ??
					document.querySelector<HTMLElement>(
						".orders [role=alert] button, .orders .client-profile h1",
					);
				target?.focus({ preventScroll: true });
				target?.scrollIntoView({ block: "nearest" });
			});
		}
		if (busy) {
			feedback.current?.focus();
			return;
		}
		if (
			propertyResult.current &&
			saved &&
			!active &&
			!locked &&
			!query.isError
		) {
			const { attribute, value } = propertyResult.current;
			return afterWorkspaceVisible(() => {
				propertyResult.current = undefined;
				const row = document.querySelector<HTMLElement>(
					"[data-property-" + attribute + '="' + CSS.escape(value) + '"]',
				);
				const history = row?.closest<HTMLDetailsElement>(
					"[data-property-history]",
				);
				if (history) history.open = true;
				const target =
					row ?? document.querySelector<HTMLElement>("[data-property-heading]");
				target?.focus({ preventScroll: true });
				target?.scrollIntoView({ block: "nearest" });
			});
		}
		if (pending || feedbackMessage) {
			window.scrollTo(0, 0);
			feedback.current?.focus();
			return;
		}
		const row =
			!id && !create && origin.current
				? document.querySelector<HTMLElement>(
						'[data-order="' + origin.current + '"]',
					)
				: null;
		if (row) {
			// Restore after the router finishes its own history scroll. A save may
			// have moved this job to the first row, so keep the target visible too.
			return afterWorkspaceVisible(() => {
				origin.current = undefined;
				// The tailor may already be typing a new search on this frame.
				if (document.querySelector(".order-list input:focus")) return;
				window.scrollTo(0, listTop.current);
				row.focus({ preventScroll: true });
				row.scrollIntoView({ block: "nearest" });
			});
		}
		if (!destination) followed.current = undefined;
		const address = id + "/" + destination;
		if (destination && address !== followed.current && order && !active && !locked) {
			return afterWorkspaceVisible(() => {
				followed.current = address;
				const target = destination === "payments"
					? document.getElementById("order-obligations")
					: destination === "item"
						? document.querySelector<HTMLElement>(".job-identity h2, .job-identity h1")
						: document.querySelector<HTMLElement>('[data-property-record="' + CSS.escape(destination) + '"]');
				const history = target?.closest<HTMLDetailsElement>("[data-property-history]");
				if (history) history.open = true;
				const heading = target ?? document.querySelector<HTMLElement>(".orders .client-profile h1");
				heading?.focus({ preventScroll: true });
				heading?.scrollIntoView({ block: "start" });
			});
		}
		document.querySelector<HTMLElement>(".orders > :not([hidden]) h1")?.focus();
	}, [
		id,
		create,
		destination,
		active,
		manage,
		order?.id,
		busy,
		feedbackMessage,
		pending,
		query.isError,
		saved,
		locked,
	]);
	function cancel() {
		if (create) {
			void open();
			return;
		}
		if (dirty.current && !confirm("Discard unsaved changes?")) return;
		if (active?.action === "slip" && copyOrigin.current?.history) {
			router.history.back();
			return;
		}
		const pay = active?.payment;
		const back = pay
			? pay.source
				? "correct-" + pay.source.version
				: pay.kind === "receipt"
					? "payment"
					: pay.kind
			: manage
				? "rates"
				: active?.scope === "set"
					? "set"
					: active?.previousFitting
						? "correct-fitting-" + active.previousFitting.id
						: active?.fittingPhoto
							? "fitting-photo-" + active.fittingPhoto
							: (active?.fitting ?? active?.addition ?? active?.action);
		clear();
		afterWorkspaceVisible(() => {
			if (pay?.source)
				document
					.querySelector<HTMLDetailsElement>(".money-history")
					?.setAttribute("open", "");
			const target = active?.property
				? (document.querySelector<HTMLElement>(
						'[data-property-trigger="' +
							CSS.escape(propertyTrigger(active.property)) +
							'"]',
					) ?? document.querySelector<HTMLElement>("[data-property-heading]"))
				: (document.querySelector<HTMLElement>(
						'[data-return="' + back + '"]',
					) ??
					(pay &&
						document.querySelector<HTMLElement>('[data-return="payment"]')));
			(active?.progress
				? (document.querySelector<HTMLElement>(
						'[data-progress="' + active.progress + '"]',
					) ?? target)
				: target
			)?.focus();
		});
		if (id) void query.refetch();
	}
	function begin(action: Task["action"], addition?: Task["addition"]) {
		if (!record) return;
		clear();
		if (action === "slip") {
			// Only the return step belongs in history. Reload and Forward never
			// reconstruct a preview or carry any message bytes.
			const push = navigator.onLine;
			copyOrigin.current = {
				id: record.id,
				top: window.scrollY,
				history: push,
			};
			if (push) {
				const opening = router.navigate({
					to: "/orders",
					search: { id: record.id, wearer },
					hash:
						router.state.location.hash === "customer-copy"
							? ""
							: "customer-copy",
					hashScrollIntoView: false,
					ignoreBlocker: true,
					resetScroll: false,
				});
				setTask({ action, original: record, index: selected, opening });
				return;
			}
		}
		setTask({ action, original: record, index: selected, addition });
		if (addition) dirty.current = true;
		if (action === "photo") void query.refetch();
	}
	async function submit(next?: Attempt, abandon = false) {
		if (working.current || (pending && next)) return;
		const command = next?.command ?? pending?.split(":")[1];
		if (!command) return;
		const photo = next?.photo ?? pending?.startsWith("photo:");
		const payment = next ? next.write?.op === "payment" : paymentPending;
		const property = next
			? next.write?.op === "property"
			: pending?.startsWith("property:");
		const op = next?.write?.op;
		const lifecycle = next
			? op === "progress" ||
				op === "deliver" ||
				op === "cancel" ||
				op === "repair" ||
				op === "fitting" ||
				op === "repeat"
			: pending?.startsWith("progress:");
		const pendingKey = payment
			? paymentKey
			: property
				? propertyKey
				: lifecycle
					? progressKey
					: key;
		if (next) {
			attempt.current = next;
			const item =
				next.write && "item" in next.write
					? next.write.item
					: next.write && "items" in next.write && next.index !== undefined
						? next.write.items[next.index]?.item
						: next.write &&
								("quote" in next.write ||
									next.write.op === "discard" ||
									next.write.op === "payment" ||
									next.write.op === "deliver")
							? focused?.item
							: photo
								? order?.item
								: undefined;
			const token = [
				photo
					? "photo"
					: payment
						? "payment"
						: property
							? "property"
							: lifecycle
								? "progress"
								: "order",
				command,
				id,
				item,
				...(lifecycle ? [op] : []),
			].join(":");
			sessionStorage.setItem(pendingKey, token);
			hold(token);
		}
		working.current = true;
		wait(true);
		say("");
		acknowledgePayment(undefined);
		ack(false);
		try {
			const check = { op: "check" as const, command, abandon };
			const isPhoto = !!photo;
			const intent = attempt.current;
			let r = confirmReply(
				next
					? await next.send()
					: photo
						? await clientAction({ data: check, signal: orderDeadline() })
						: await orderAction({ data: check, signal: orderDeadline() }),
				isPhoto,
				intent?.write,
			);
			if (!next && !abandon && r.status === "missing") {
				if (!intent || intent !== attempt.current) {
					say(
						"No confirmed save yet. Check again or stop this attempt before replacing it.",
					);
					return;
				}
				r = confirmReply(await intent.send(), isPhoto, intent.write);
			}
			if (r.status === "denied") {
				lost();
				return;
			}
			if (r.status === "unavailable") throw Error(r.requestId);
			if (r.status === "processing") {
				say("Photo still processing. Check again shortly.");
				return;
			}
			if (
				!intent &&
				(payment || property) &&
				r.status === "saved" &&
				(r.op !== (payment ? "payment" : "property") ||
					r.id !== pending?.split(":")[2])
			)
				throw Error("Unexpected order acknowledgement");
			if (!intent && lifecycle && r.status === "saved") {
				const [, , source, , operation] = pending?.split(":") ?? [];
				if (operation !== r.op || (!["repair", "repeat"].includes(operation ?? "") && source !== r.id))
					throw Error("Unexpected piece progress acknowledgement");
			}
			sessionStorage.removeItem(pendingKey);
			hold(null);
			attempt.current = null;
			if (r.status === "saved") {
				clear();
				if ("BroadcastChannel" in window) {
					const channel = new BroadcastChannel("stitch-clients");
					channel.postMessage("refresh");
					channel.close();
				}
				void cache.invalidateQueries({
					queryKey: [workspace, "orders", "list"],
				});
				overviewChanged(cache, workspace);
				if (photo || r.op === "payment")
					void cache.invalidateQueries({ queryKey: [workspace, "clients"] });
				working.current = false;
				if (r.op === "rate" && !id && !create) {
					savedRate(command);
					manageRates(true);
					void cache.invalidateQueries({
						queryKey: [workspace, "orders", "rates"],
					});
				}
				const target =
					r.op === "rate"
						? undefined
						: photo
							? pending?.split(":")[2] || id
							: r.id;
				// Keep the old form inert until the destination has actually loaded.
				if (target && target !== id) await open(target);
				if (property && !intent && target !== id)
					choose(pending?.split(":")[3]);
				if (r.op === "payment") {
					if (r.id === id) await query.refetch();
					ack(true);
					if (!intent && pending?.split(":")[3]) choose(pending.split(":")[3]);
					acknowledgePayment({
						id: r.id,
						version: r.version,
						recovered: !next,
					});
					return;
				}
				let propertyRefreshFailed = false;
				if (id && target === id && r.op !== "rate") {
					const result = await query.refetch();
					const change =
						intent?.write?.op === "property" ? intent.write.change : undefined;
					if (change || article) {
						propertyRefreshFailed = result.isError;
						if (!result.isError) {
							const item = result.data?.items[intent?.index ?? selected];
							const row =
								change?.action === "receive" || change?.action === "stock"
									? item?.articles.find((a) => a.receivedVersion === r.version)
											?.id
									: change && "article" in change
										? change.article
										: article?.id;
							const supply =
								change?.action === "supply"
									? item?.supplies.find(
											(s) =>
												s.name.toLowerCase() ===
												change.supply.name.toLowerCase(),
										)?.name
									: undefined;
							propertyResult.current = row
								? { attribute: "record", value: row }
								: supply
									? { attribute: "supply", value: supply }
									: undefined;
						}
					}
					if (intent?.index !== undefined && !result.isError)
						choose(result.data?.items[intent.index]?.item);
					else if (!intent && !result.isError) {
						// The form and its selected position are gone after reload.
						// Use the first event of the new item, never just the last
						// row, which another tab may have added since the receipt.
						const original = pending?.split(":")[3];
						const version = r.version;
						const added = result.data?.items.find(
							(i) => i.events.at(-1)?.version === version,
						);
						choose(
							r.op === "split"
								? added?.item
								: original || (!photo && added?.item) || undefined,
						);
					}
				}
				ack(true);
				setPriceSaved(r.op === "estimate" || r.op === "confirm");
				const propertyLabel =
					intent?.write?.op === "property"
						? {
								receive: "Receipt saved",
								stock: "Studio cloth saved",
								return: "Return recorded",
								assess: "Material check saved",
								supply: "Supply saved",
							}[intent.write.change.action]
						: undefined;
				say(
					propertyRefreshFailed
						? "Save confirmed. Refresh the order to see the updated property."
						: !next
							? lifecycle && savedLabels[r.op]
								? savedLabels[r.op] + ". Save confirmed."
								: "Save confirmed. Showing the latest record."
							: (propertyLabel ?? savedLabels[r.op] ?? "Saved") +
								" at " +
								new Date().toLocaleTimeString("en-IN", {
									timeZone: zone,
									hour: "numeric",
									minute: "2-digit",
								}),
				);
			} else if (r.status === "abandoned") {
				say("Attempt stopped. No change was saved.");
			} else if (r.status === "conflict") {
				void cache.invalidateQueries({
					queryKey: [workspace, "orders", "list"],
				});
				if (manage) {
					void cache.invalidateQueries({
						queryKey: [workspace, "orders", "rates"],
					});
					say(
						"This rate changed elsewhere. Check the saved price before editing again.",
					);
					return;
				}
				const result = id ? await query.refetch() : null;
				if (
					result?.data &&
					!result.isError &&
					(active?.action === "edit" ||
						active?.action === "review" ||
						active?.action === "price" ||
						active?.action === "payment" ||
						active?.action === "property")
				)
					compare(result.data);
				if (active?.action === "photo") {
					say(
						article
							? "Details changed. Check the article and owner, then confirm photo permission again."
							: "Details changed. Review the wearer and job, then confirm permission again.",
					);
					return;
				}
				say(
					result?.isError
						? "Couldn’t compare changes. Reconnect and try again."
						: "This order changed elsewhere. Review the saved details before trying again.",
				);
				if (active?.action === "hold" && result?.data && !result.isError)
					compare(result.data);
			} else if (r.status === "blocked" && photo) {
				dirty.current = false;
				setTask(undefined);
				say(
					article
						? "Photo unavailable for this receipt. Check the article and owner."
						: "Photo capture stopped. Check the wearer’s eligibility.",
				);
				void query.refetch();
			} else
				say(
					r.status === "invalid"
						? photo
							? "Choose a smaller single-frame JPEG, PNG or WebP."
							: property
								? "Check the article tag and dates against the saved property."
								: "Check the order details."
						: property
							? "Property action unavailable. Check the saved article, owner and item."
							: "Action unavailable. Check the contact, wearer and order status.",
				);
		} catch (e) {
			say(
				(photo
					? "Photo save not confirmed. The order is still saved."
					: "Save not confirmed.") +
					(lifecycle
						? " Check the previous save before making another change."
						: " Reconnect and check before trying again.") +
					failureReference(e),
			);
		} finally {
			working.current = false;
			wait(false);
		}
	}
	function save(q: Write, index?: number) {
		void submit({
			command: q.command,
			photo: false,
			write: q,
			index,
			send: () => orderAction({ data: q, signal: orderDeadline() }),
		});
	}
	const mark = () => {
		dirty.current = true;
	};
	return (
		<main
			className="clients orders"
			data-view={editing ? "task" : id ? "profile" : "directory"}
		>
			<div
				className="client-feedback"
				data-saved={saved}
				data-error={!!feedbackMessage && !saved && !busy}
				ref={feedback}
				tabIndex={-1}
				aria-live="polite"
			>
				{busy ? (
					<p>
						<Spinner />
						{!attempt.current && pending ? "Checking save…" : "Saving…"}
					</p>
				) : feedbackMessage ? (
					<p>
						{saved ? <CircleCheck aria-hidden /> : <Info aria-hidden />}
						{feedbackMessage}
					</p>
				) : null}
				{priceSaved &&
					saved &&
					feedbackMessage &&
					!locked &&
					record &&
					record.items.length > 1 &&
					order && (
						<Button
							variant="link"
							onClick={() => {
								const heading =
									document.querySelector<HTMLElement>(".job-identity h2");
								heading?.focus({ preventScroll: true });
								heading?.scrollIntoView({ block: "start" });
							}}
						>
							View item {order.position}
						</Button>
					)}
				{pending && !busy && !feedbackMessage && (
					<p>
						There’s an unconfirmed save in this tab. Check it before starting
						another.
					</p>
				)}
				{pending && !busy && (
					<p>
						{(paymentPending || active?.action === "payment") &&
							"Don’t collect or enter money again. "}
						Stop attempt checks what saved and blocks a late save.
					</p>
				)}
				{pending && !busy && (
					<div className="client-actions">
						<Button onClick={() => void submit()}>
							{attempt.current ? "Check and retry" : "Check previous save"}
						</Button>
						<Button
							variant="outline"
							onClick={() => void submit(undefined, true)}
						>
							Stop attempt
						</Button>
					</div>
				)}
			</div>
			<div
				hidden={!!id || create || manage}
				inert={locked}
				onClickCapture={() => {
					listTop.current = window.scrollY;
				}}
			>
				<div className="order-list">
					<OrderList
						onPick={choose}
						rates={() => {
							clear();
							manageRates(true);
						}}
					/>
				</div>
			</div>
			{editing ? (
				<section
					className={
						active?.property ? "client-task property-task" : "client-task"
					}
					onFocusCapture={(e) => revealField(e.target)}
					onInputCapture={(e) => {
						if (e.target instanceof HTMLElement) revealField(e.target);
					}}
					inert={locked}
					onChangeCapture={
						active?.action !== "property" &&
						active?.action !== "hold" &&
						active?.action !== "photo"
							? undefined
							: mark
					}
					onKeyDown={(e) => {
						if (e.key !== "Escape" || locked || e.defaultPrevented) return;
						e.preventDefault();
						if (!backStep.current?.()) cancel();
					}}
				>
					{manage ? (
						<Rates
							backStep={backStep}
							key={rateKey}
							resetDirty={() => {
								dirty.current = false;
								say("");
							}}
							{...{ save, mark, cancel }}
						/>
					) : active?.action === "slip" ? (
						<CustomerCopy
							key={workspace + active.original.id}
							opening={active.opening}
							order={active.original}
							latest={query.isError ? undefined : record}
							refresh={async () => {
								const r = await query.refetch();
								return r.isError ? undefined : r.data;
							}}
							cancel={cancel}
						/>
					) : active?.action === "payment" ? (
						<PaymentEditor
							backStep={backStep}
							order={active.original}
							action={active.payment!}
							latest={record}
							refreshFailed={query.isError}
							refreshing={query.isFetching}
							refresh={() => void query.refetch()}
							{...{ save, mark, cancel }}
						/>
					) : active?.action === "price" ? (
						<QuoteEditor
							backStep={backStep}
							order={active.original}
							selected={active.index}
							scope={active.scope!}
							{...{ save, mark, cancel, latest, zone }}
						/>
					) : active?.action === "hold" && focused ? (
						<>
							{savedJob && (
								<div className="client-context">
									Saved: {caption(savedJob)} for {savedJob.name}.{" "}
									{savedJob.hold
										? "Already on hold: " + savedJob.hold
										: "Review before confirming the hold again."}
								</div>
							)}
							<Hold
								order={savedJob ?? focused}
								itemNumber={
									active.original.items.length > 1
										? active.index + 1
										: undefined
								}
								locked={locked || !!savedJob?.hold}
								cancel={cancel}
								save={(reason) =>
									save({
										op: "hold",
										item: focused.item,
										id: active.original.id,
										version: latest?.version ?? active.original.version,
										command: crypto.randomUUID(),
										reason,
									})
								}
							/>
							{savedJob?.hold && (
								<Button onClick={cancel}>Use saved details</Button>
							)}
						</>
					) : active?.action === "progress" && active.progress && focused ? (
						<ProgressEditor
							initial={active.original}
							current={query.isError ? undefined : record}
							item={focused.item}
							task={active.progress}
							save={(write) => save(write, active.index)}
							cancel={cancel}
						/>
					) : active?.action === "property" && focused && active.property ? (
						<PropertyEditor
							job={focused}
							edit={active.property}
							latest={savedJob}
							{...{ save, cancel, locked, backStep }}
						/>
					) : active?.action === "fitting" && active.fitting && focused ? (
						<FittingEditor
							order={active.original}
							item={focused}
							task={active.fitting}
							previous={active.previousFitting}
							unit={unit ?? "in"}
							latest={query.isError ? undefined : record}
							refresh={query.refetch}
							save={(q) => save(q, active.index)}
							{...{ mark, cancel }}
						/>
					) : active?.action === "photo" ? (
						order &&
						!photoBlocked && (
							<div className="client-paper">
								<h1 tabIndex={-1}>
									{article
										? "Property photo · " + article.tag + " · " + subject?.name
										: fittingPhoto ? "Fitting photo for " + order.name
											: "Reference photo for " + order.name}
								</h1>
								{article ? (
									<PropertyContext job={order} />
								) : (
									<p className="client-hint photo-context">
										{active.original.items.length > 1 &&
											"Item " + (active.index + 1) + " · "}
										{caption(order)} ·{" "}
										{order.booked ? "Delivery" : "Proposed delivery"}:{" "}
										{formatDay(order.delivery)}
									</p>
								)}
								{!article && !fittingPhoto && active.original.items.length > 1 && (
									<p className="client-hint">
										Only this item will show the photo in Orders. It also
										appears on {order.name}’s profile.
									</p>
								)}
								<Photo
									article={article?.tag}
									person={{
										name: subject?.name ?? order.name,
										version: subject?.version ?? order.revision,
										contact:
											order.contact === (subject?.id ?? order.wearer)
												? null
												: order.contact,
									}}
									contactName={order.family}
									originalVersion={
										article
											? focused!.owners.find((o) => o.id === article.owner)!
													.version
											: focused!.revision
									}
									orderVersion={order.version}
									checking={query.isFetching}
									error={query.error}
									refresh={() => void query.refetch()}
									locked={locked}
									cancel={cancel}
									save={(file) => {
										const command = crypto.randomUUID();
										void submit({
											command,
											photo: true,
											send: () =>
												sendPhoto(
													{
														id: subject?.id ?? order.wearer,
														version: subject?.version ?? order.revision,
													},
													file,
													command,
													{
														item: order.item,
														version: order.version,
														...(article ? { article: article.id } : {}),
														...(fittingPhoto ? { fitting: fittingPhoto } : {}),
													},
												),
										});
									}}
								/>
							</div>
						)
					) : (
						<Editor
							backStep={backStep}
							key={id ?? wearer ?? "new"}
							original={active?.original}
							startIndex={active?.index ?? 0}
							addition={active?.addition}
							startReview={active?.action === "review"}
							refreshOrder={id ? async () => {
								const next = await query.refetch();
								if (next.isError || !next.data) return false;
								compare(next.data);
								return true;
							} : undefined}
							{...{ latest, workspace, zone, wearer, cancel, save, locked }}
							dirty={mark}
						/>
					)}
				</section>
			) : id ? (
				<section className="client-profile" inert={locked}>
					<Button variant="ghost" onClick={() => void open()}>
						<ArrowLeft aria-hidden />
						Orders
					</Button>
					{query.isError && (
						<Alert variant="destructive">
							{order ? (
								<AlertTitle>
									Couldn’t refresh. Showing the last saved order.
								</AlertTitle>
							) : (
								<h1 tabIndex={-1}>Couldn’t open this order.</h1>
							)}
							<p>
								Check the connection or choose another order.
								{failureReference(query.error)}
							</p>
							<Button onClick={() => void query.refetch()}>Retry</Button>
						</Alert>
					)}
					{order && record ? (
						<Detail
							property={
								query.isError
									? undefined
									: (property) => {
											clear();
											setTask({
												action:
													property.action === "photo" ? "photo" : "property",
												property,
												original: record,
												index: selected,
											});
											if (property.action === "photo") void query.refetch();
										}
							}
							key={order.item}
							order={record}
							selected={selected}
							paymentsUnavailable={
								query.isError || (!!paymentAck && !savedEntry)
							}
							choose={(n) => {
								choose(record.items[n]!.item);
								say("");
								propertyResult.current = undefined;
								requestAnimationFrame(() => {
									const heading =
										document.querySelector<HTMLElement>(".job-identity h2");
									heading?.focus({ preventScroll: true });
									heading?.scrollIntoView({ block: "start" });
								});
							}}
							split={() =>
								save(
									{
										op: "split",
										item: order.item,
										id,
										version: order.version,
										command: crypto.randomUUID(),
									},
									record.items.length,
								)
							}
							pay={(payment) => {
								clear();
								setTask({
									action: "payment",
									original: record,
									index: selected,
									payment,
								});
								void query.refetch();
							}}
							price={(scope) => {
								clear();
								setTask({
									original: record,
									index: selected,
									action: "price",
									scope,
								});
							}}
								fitting={query.isError ? undefined : (fitting, previousFitting) => {
									clear();
									setTask({ action: "fitting", original: record, index: selected, fitting, previousFitting });
									void query.refetch();
								}}
								fittingPhoto={query.isError ? undefined : (fittingPhoto) => {
									clear();
									setTask({ action: "photo", original: record, index: selected, fittingPhoto });
									void query.refetch();
								}}
							progress={
								query.isError
									? undefined
									: (progress) => {
											clear();
											setTask({
												action: "progress",
												original: record,
												index: selected,
												progress,
											});
											void query.refetch();
										}
							}
							{...{ zone, begin }}
							resume={() =>
								save({
									op: "resume",
									item: order.item,
									id,
									version: order.version,
									command: crypto.randomUUID(),
								})
							}
						/>
					) : query.isPending ? (
						<LoadingOrders single />
					) : null}
				</section>
			) : null}
		</main>
	);
}
