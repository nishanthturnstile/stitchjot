import { Combobox } from "@base-ui/react/combobox";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Toggle } from "@base-ui/react/toggle";
import { ToggleGroup } from "@base-ui/react/toggle-group";
import { Monogram } from "../Monogram";
import { Spinner } from "@/ui/spinner";
import {
	Archive,
	ChevronRight,
	Plus,
	Search,
	SearchX,
	UsersRound,
	X,
} from "lucide-react";
import { Input } from "@/ui/input";
import { Button } from "@/ui/button";
import { clientAction } from "../api";
import type { Summary } from "../model";
import { failureReference } from "../model";
import { lost } from "../../access/session/Workspace";
export function Directory({
	workspace,
	select,
	create,
	archived,
	filter,
}: {
	workspace: string;
	select: (id: string, row: Summary) => void;
	create?: () => void;
	archived: boolean;
	filter?: (v: boolean) => void;
}) {
	const searchBox = useRef<HTMLInputElement>(null);
	const [input, set] = useState("");
	const [term, search] = useState("");
	const [position, setPosition] = useState({
		term: "",
		archived: false,
		page: 0,
	});
	const page =
		position.term === term && position.archived === archived
			? position.page
			: 0;
	function go(next: number) {
		setPosition({ term, archived, page: next });
		searchBox.current?.focus();
	}
	useEffect(() => {
		const t = setTimeout(() => search(input), 180);
		return () => clearTimeout(t);
	}, [input]);
	const query = useQuery({
		queryKey: [workspace, "clients", "find", archived, term, page],
		queryFn: async ({ signal }) => {
			const r = await clientAction({
				data: { op: "find", term, archived, page },
				signal,
			});
			if (r.status === "denied") lost();
			if (r.status !== "found")
				throw Error(r.status === "unavailable" ? r.requestId : "");
			return r;
		},
		retry: false,
		gcTime: 0,
		networkMode: "always",
	});
	const loading = query.isPending || input !== term;
	const rows = loading ? [] : (query.data?.rows ?? []);
	const contacts = rows.filter((row) => !row.contact).length;
	const empty = term
		? "No matching clients."
		: archived
			? "No archived clients."
			: "No clients yet.";
	const EmptyIcon = term ? SearchX : archived ? Archive : UsersRound;
	return (
		<section className="directory" aria-label="Find a client">
			{create && (
				<div className="client-bar">
					<div>
						<h1 tabIndex={-1}>Clients</h1>
						{rows.length > 0 && (
							<p className="client-hint" aria-live="polite">
								{contacts} {contacts === 1 ? "contact" : "contacts"} ·{" "}
								{rows.length} {rows.length === 1 ? "wearer" : "wearers"}
								{page || query.data?.more ? " on this page" : ""}
							</p>
						)}
					</div>
					<Button onClick={create}>
						<Plus data-icon="inline-start" aria-hidden />
						New client
					</Button>
				</div>
			)}
			<Combobox.Root<Summary>
				inline
				items={rows}
				filter={null}
				value={null}
				inputValue={input}
				onInputValueChange={(text, event) => {
					if (event.reason !== "item-press") {
						set(text);
						setPosition({ term: text, archived, page: 0 });
					}
				}}
				itemToStringLabel={(r) => r.name}
				onValueChange={(r) => {
					if (r) select(r.id, r);
				}}
			>
				<div className="client-tools">
					<div className="client-search">
						<Search aria-hidden />
						<Combobox.Input
							ref={searchBox}
							aria-label="Search name or phone"
							placeholder="Search by name or phone"
							maxLength={100}
							autoComplete="off"
							render={<Input />}
						/>
						{input && (
							<Button
								aria-label="Clear search"
								title="Clear search"
								size="icon"
								variant="ghost"
								onClick={() => {
									set("");
									setPosition({ term: "", archived, page: 0 });
									searchBox.current?.focus();
								}}
							>
								<X aria-hidden />
							</Button>
						)}
					</div>
					{filter && (
						<ToggleGroup
							className="client-filters"
							aria-label="Show clients"
							value={[archived ? "Archived" : "Active"]}
							onValueChange={([next]) => {
								if (!next) return;
								const showArchived = next === "Archived";
								setPosition({ term, archived: showArchived, page: 0 });
								filter(showArchived);
							}}
						>
							{["Active", "Archived"].map((label) => (
								<Toggle
									key={label}
									value={label}
									render={<Button variant="ghost" />}
								>
									{label}
								</Toggle>
							))}
						</ToggleGroup>
					)}
				</div>
				<Combobox.Status className="client-empty">
					{loading ? (
						<>
							<Spinner />
							Searching…
						</>
					) : query.isError ? (
						<>Couldn’t load clients.{failureReference(query.error)}</>
					) : rows.length ? null : (
						<>
							<EmptyIcon aria-hidden />
							<strong>{empty}</strong>
							<span>
								{term
									? "Try a shorter name or part of a phone number."
									: archived
										? "Contacts you archive will appear here with their wearers."
										: "Start with a name and phone number. You can add other wearers later."}
							</span>
						</>
					)}
				</Combobox.Status>
				{!loading && query.isError && (
					<Button variant="outline" onClick={() => void query.refetch()}>
						Retry search
					</Button>
				)}
				<div className="client-ledger" hidden={!rows.length}>
					<div className="client-columns" aria-hidden>
						<span>Name</span>
						<span>Relationship</span>
						<span>Phone</span>
					</div>
					<Combobox.List aria-label="Wearers">
						{(r: Summary, i: number) => (
							<Combobox.Item
								key={r.id}
								value={r}
								index={i}
								data-contact={!r.contact}
								data-row={r.id}
								onKeyDown={(event) => {
									if (event.key === "Enter" || event.key === " ") {
										event.preventDefault();
										select(r.id, r);
									}
									if (event.key === "ArrowUp" || event.key === "ArrowDown") {
										event.preventDefault();
										searchBox.current?.focus();
									}
								}}
							>
								<span className="client-name">
									<Monogram name={r.name} />
									<strong>{r.name}</strong>
								</span>
								<span className="client-role">
									{r.contact
										? "Wearer · Contact: " + r.family
										: "Contact and wearer"}
								</span>
								<span className="phone-end">
									•••• {r.phone.replace(/\D/g, "").slice(-4)}
								</span>
								<ChevronRight aria-hidden />
							</Combobox.Item>
						)}
					</Combobox.List>
				</div>
			</Combobox.Root>
			{(page > 0 || query.data?.more) && (
				<div className="client-actions" role="group" aria-label="Client pages">
					<Button
						variant="outline"
						disabled={loading || page === 0}
						onClick={() => go(page - 1)}
					>
						Previous
					</Button>
					<span aria-live="polite">Page {page + 1}</span>
					<Button
						variant="outline"
						disabled={loading || !query.data?.more}
						onClick={() => go(page + 1)}
					>
						Next
					</Button>
				</div>
			)}
		</section>
	);
}
