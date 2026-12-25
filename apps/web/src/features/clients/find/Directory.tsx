import { Combobox } from "@base-ui/react/combobox";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ChevronRight, Plus, Search } from "lucide-react";
import { Input } from "@/ui/input";
import { Button } from "@/ui/button";
import { clientAction } from "../api";
import type { Summary } from "../model";
import { failureReference } from "../model";
import { lost } from "../../access/session/Workspace";
export function Directory({
	workspace,
	id,
	select,
	create,
	archived,
	filter,
}: {
	workspace: string;
	id: string | undefined;
	select: (id: string) => void;
	create: () => void;
	archived: boolean;
	filter: (v: boolean) => void;
}) {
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
		document.querySelector<HTMLInputElement>(".client-search input")?.focus();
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
	return (
		<section className="directory" aria-label="Find a client">
			<div className="client-bar">
				<h1 tabIndex={-1}>Clients</h1>
				<Button onClick={create}>
					<Plus aria-hidden />
					New client
				</Button>
			</div>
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
					if (r) select(r.id);
				}}
			>
				<Combobox.Label>Search name or phone</Combobox.Label>
				<div className="client-search">
					<Search aria-hidden />
					<Combobox.Input
						maxLength={100}
						autoComplete="off"
						render={<Input />}
					/>
				</div>
				<div className="client-actions" role="group" aria-label="Show clients">
					{["Active", "Archived"].map((label, i) => (
						<Button
							key={label}
							variant={archived === !!i ? "secondary" : "ghost"}
							aria-pressed={archived === !!i}
							onClick={() => {
								setPosition({ term, archived: !!i, page: 0 });
								filter(!!i);
							}}
						>
							{label}
						</Button>
					))}
				</div>
				<Combobox.Status>
					{loading
						? "Searching…"
						: query.isError
							? "Couldn’t load clients." + failureReference(query.error)
							: rows.length
								? ""
								: term
									? "No matching clients."
									: archived
										? "No archived clients."
										: "No clients yet. Add your first contact."}
				</Combobox.Status>
				{query.isError && (
					<Button variant="outline" onClick={() => void query.refetch()}>
						Retry search
					</Button>
				)}
				<Combobox.List aria-label="Wearers">
					{(r: Summary, i: number) => (
						<Combobox.Item
							key={r.id}
							value={r}
							index={i}
							data-contact={!r.contact}
							data-current={id === r.id}
							data-row={r.id}
						>
							<span>
								<strong>{r.name}</strong>
								<small>
									{r.contact
										? "Wearer · Contact: " + r.family
										: "Contact and wearer"}
								</small>
							</span>
							<span className="phone-end">
								•••• {r.phone.replace(/\D/g, "").slice(-4)}
							</span>
							<ChevronRight aria-hidden />
						</Combobox.Item>
					)}
				</Combobox.List>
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
