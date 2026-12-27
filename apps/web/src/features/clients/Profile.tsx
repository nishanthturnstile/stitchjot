import { Measurements } from "../measurements/Measurements";
import { Link } from "@tanstack/react-router";
import { OrderList } from "../orders/find/OrderList";
import type { Ref } from "react";
import {
	Plus,
	Archive,
	ArchiveRestore,
	Camera,
	Check,
	Pencil,
	UserRoundPlus,
} from "lucide-react";
import { Button, buttonVariants } from "@/ui/button";
import type { Person, RecordData } from "./model";
import { Monogram } from "./Monogram";
import { SavedPhoto } from "./reference-photo/Photo";

export function Profile({
	record,
	title,
	select,
	edit,
	add,
	photo,
	archive,
	privacy,
}: {
	record: RecordData;
	title: Ref<HTMLHeadingElement>;
	select: (id: string) => void;
	edit: (person: Person) => void;
	add: () => void;
	photo: () => void;
	archive: () => void;
	privacy: () => void;
}) {
	const { person, family, members, photos } = record;
	const { archived } = family;
	const editing = (p: Person) => (
		<Button variant="outline" onClick={() => edit(p)}>
			<Pencil aria-hidden data-icon="inline-start" />
			{p.contact ? "Edit wearer" : "Edit contact"}
		</Button>
	);
	return (
		<>
			<header className="client-bar">
				<div className="client-identity">
					<Monogram name={person.name} />
					<div>
						<h1 ref={title} tabIndex={-1}>
							For {person.name}
						</h1>
						<p className="client-hint">
							{person.contact
								? "Contact: " + family.name
								: "Contact and wearer"}{" "}
							{family.phone && " · " + family.phone}
						</p>
					</div>
				</div>
				{archived ? (
					<strong className="client-archived">
						<Archive aria-hidden />
						Archived
					</strong>
				) : (
					<div className="client-actions">
						<Link
							className={buttonVariants()}
							to="/orders"
							search={{ create: true, wearer: person.id }}
							preload={false}
						>
							<Plus aria-hidden data-icon="inline-start" />
							New order
						</Link>
						{editing(person)}
					</div>
				)}
			</header>
			{(members.length > 1 || (!archived && !family.erased)) && (
				<div className="client-bar client-family">
					{members.length > 1 ? (
						<div
							className="client-actions"
							role="group"
							aria-label="Wearers for this contact"
						>
							{members.map((member) =>
								member.id === person.id ? (
									<strong key={member.id} aria-current="true">
										<Check aria-hidden />
										{member.name}
									</strong>
								) : (
									<Button
										key={member.id}
										variant="ghost"
										onClick={() => select(member.id)}
									>
										{member.name}
									</Button>
								),
							)}
						</div>
					) : (
						<span>Other wearers can share this contact.</span>
					)}
					{!archived && !family.erased && (
						<Button variant="ghost" onClick={add}>
							<UserRoundPlus aria-hidden data-icon="inline-start" />
							Add wearer
						</Button>
					)}
				</div>
			)}
			<div className="client-paper client-record">
				<div className="client-actions">
					<Button variant="outline" data-privacy-trigger onClick={privacy}>Privacy</Button>
				</div>
				<section>
					<h2>Wearer notes</h2>
					{person.preferences && (
						<p>
							<strong>Preferences: </strong>
							{person.preferences}
						</p>
					)}
					{person.instructions && (
						<p>
							<strong>Instructions: </strong>
							{person.instructions}
						</p>
					)}
					{!person.preferences && !person.instructions && (
						<p className="client-hint">No preferences or instructions yet.</p>
					)}
				</section>
				<section>
					<div className="client-bar">
						<h2>Contact details</h2>
						{!archived && !family.erased && person.contact && editing(family)}
					</div>
					<dl>
						{[
							["Contact", family.name],
							["Phone", family.phone],
							["WhatsApp", family.whatsapp],
							["Email", family.email],
							["Address", family.address],
						].map(
							([label, value]) =>
								value && (
									<div key={label}>
										<dt>{label}</dt>
										<dd>{value}</dd>
									</div>
								),
						)}
					</dl>
				</section>
				<section>
					<div className="client-bar">
						<h2>Reference photos</h2>
						{!person.minor && !archived && (
							<Button variant="outline" onClick={photo}>
								<Camera aria-hidden data-icon="inline-start" />
								Add photo
							</Button>
						)}
					</div>
					{person.minor ? (
						<p className="client-hint">Photos are blocked for minors.</p>
					) : photos.length ? (
						<div className="client-photos">
							{photos.map((key) => (
								<SavedPhoto key={key} id={key} name={person.name} />
							))}
						</div>
					) : (
						<p className="client-hint">No reference photos.</p>
					)}
				</section>
				<section>
					<Measurements key={person.id} wearer={person.id} />
					<h2>Order history</h2>
					<OrderList key={person.id} wearer={person} />
				</section>
			</div>
			{!family.erased && (
				<Button variant={archived ? "default" : "ghost"} onClick={archive}>
					{archived ? (
						<ArchiveRestore aria-hidden data-icon="inline-start" />
					) : (
						<Archive aria-hidden data-icon="inline-start" />
					)}
					{archived ? "Restore contact" : "Archive contact"}
				</Button>
			)}
		</>
	);
}
