import { Camera, Package, Undo2 } from "lucide-react";
import { Button } from "@/ui/button";
import { SavedPhoto } from "../../clients/reference-photo/Photo";
import { caption, formatDay, type Job } from "../model";
import type { Article, Supply } from "./model";
import "./property.css";

export type Edit =
	| { action: "receive" }
	| { action: "stock" }
	| { action: "assess" | "return" | "photo"; article: Article }
	| { action: "supply"; supply?: Supply };

export function propertyTrigger(edit: Edit) {
	if ("article" in edit) return edit.action + "-" + edit.article.id;
	return edit.action === "supply" && edit.supply
		? "supply-" + edit.supply.name
		: edit.action;
}

export function PropertyContext({ job }: { job: Job }) {
	return (
		<div className="property-context">
			<strong>
				Item {job.position} · {caption(job)}
			</strong>
			<dl>
				<div>
					<dt>Wearer</dt>
					<dd>{job.name}</dd>
				</div>
				<div>
					<dt>Booking contact</dt>
					<dd>{job.family}</dd>
				</div>
			</dl>
		</div>
	);
}

function Receipt({
	article,
	job,
	edit,
}: {
	article: Article;
	job: Job;
	edit?: ((edit: Edit) => void) | undefined;
}) {
	const { id, tag, kind, received, condition, returned, outcome, assessment } =
		article;
	const owner = job.owners.find((o) => o.id === article.owner);
	const material = kind !== "Sample garment";
	const assessmentLabel =
		assessment?.suitability === "Unchecked" || !assessment
			? "Suitability unchecked"
			: assessment.suitability;
	return (
		<article
			className="property-receipt"
			aria-label={tag}
			data-property-record={id}
			tabIndex={-1}
		>
			<div className="property-receipt-head">
				<div>
					<h4>{tag}</h4>
					<p>
						{kind}{" "}
						<span className="property-owner">
							Owner · {owner?.name ?? "Tailor"}
						</span>
					</p>
				</div>
				<strong className={returned ? "property-returned" : "property-pending"}>
					{!article.owner
						? "Studio stock"
						: returned
							? "Returned"
							: "Return pending"}
				</strong>
			</div>
			<dl className="property-facts">
				<div>
					<dt>
						{!article.owner
							? "Allocated"
							: returned
								? "Received"
								: "In hand since"}
					</dt>
					<dd>
						<time dateTime={received}>{formatDay(received)}</time> · {condition}
					</dd>
				</div>
				{returned && (
					<div>
						<dt>Returned</dt>
						<dd>
							<time dateTime={returned}>{formatDay(returned)}</time> · {outcome}
						</dd>
					</div>
				)}
				{material && (
					<>
						<div>
							<dt>Material</dt>
							<dd>
								<strong>{assessmentLabel}</strong>
								{assessment?.reason && (
									<span className="property-owner">{assessment.reason}</span>
								)}
							</dd>
						</div>
						{kind === "Saree" && (
							<div>
								<dt>Detach saree piece</dt>
								<dd>{assessment?.detach ?? "Not asked"}</dd>
							</div>
						)}
						<div>
							<dt>Substitute material</dt>
							<dd>{assessment?.substitute ?? "Not asked"}</dd>
						</div>
					</>
				)}
			</dl>
			{assessment &&
				(assessment.length ||
					assessment.width ||
					assessment.direction ||
					assessment.border ||
					assessment.wash) && (
					<details className="property-disclosure">
						<summary>Usable dimensions and cloth checks</summary>
						<dl className="property-facts">
							<div>
								<dt>Usable length</dt>
								<dd>
									{assessment.length
										? assessment.length + " " + assessment.unit
										: "Unknown"}
								</dd>
							</div>
							<div>
								<dt>Usable width</dt>
								<dd>
									{assessment.width
										? assessment.width + " " + assessment.unit
										: "Unknown"}
								</dd>
							</div>
							<div>
								<dt>Direction</dt>
								<dd>{assessment.direction || "Unknown"}</dd>
							</div>
							<div>
								<dt>Border</dt>
								<dd>{assessment.border || "Unknown"}</dd>
							</div>
							<div>
								<dt>Pre-wash or shrinkage</dt>
								<dd>{assessment.wash || "Undecided"}</dd>
							</div>
						</dl>
					</details>
				)}
			{edit && !returned && (job.minor || owner?.minor) && (
				<p className="client-hint">Property photos are blocked for minors.</p>
			)}
			{article.photos.length > 0 && (
				<div className="client-photos">
					{article.photos.map((photo) => (
						<SavedPhoto key={photo} id={photo} name={tag} />
					))}
				</div>
			)}
			{edit && !returned && (
				<div className="client-actions property-actions">
					{article.owner && (
						<Button
							variant="outline"
							data-property-trigger={"return-" + id}
							onClick={() => edit({ action: "return", article })}
						>
							<Undo2 aria-hidden data-icon="inline-start" />
							Record return
						</Button>
					)}
					{material && !job.erased && (
						<Button
							variant="outline"
							data-property-trigger={"assess-" + id}
							onClick={() => edit({ action: "assess", article })}
						>
							Check material
						</Button>
					)}
					{!job.erased && !job.archived && !job.minor && owner && !owner.minor && !owner.erased && (
						<Button
							variant="ghost"
							data-property-trigger={"photo-" + id}
							onClick={() => edit({ action: "photo", article })}
						>
							<Camera aria-hidden data-icon="inline-start" />
							Add property photo
						</Button>
					)}
				</div>
			)}
		</article>
	);
}

export function Property({
	job,
	edit,
}: {
	job: Job;
	edit?: ((e: Edit) => void) | undefined;
}) {
	const inHand = job.articles.filter((a) => a.owner && !a.returned);
	const stock = job.articles.filter((a) => !a.owner);
	const returned = job.articles
		.filter((a) => a.owner && a.returned)
		.sort((a, b) => (b.returned ?? "").localeCompare(a.returned ?? ""));
	const stillNeeded = job.supplies.filter((s) => s.state === "Still needed");
	const otherSupplies = job.supplies.filter((s) => s.state !== "Still needed");
	return (
		<section
			className="property"
			aria-label={`Customer property · Item ${job.position}`}
		>
			<div className="property-header">
				<div>
					<h2
						tabIndex={-1}
						data-property-heading
						data-cut-destination="property"
					>
						<Package aria-hidden /> Customer property
					</h2>
					<p className="client-hint">
						Item {job.position} · {caption(job)} for {job.name}
					</p>
					{stillNeeded.length > 0 && (
						<Button
							variant="link"
							className="property-supply-link"
							onClick={(event) => {
								const heading = event.currentTarget
									.closest(".property")
									?.querySelector<HTMLElement>("[data-property-supplies]");
								heading?.focus({ preventScroll: true });
								heading?.scrollIntoView({ block: "start" });
							}}
						>
							{stillNeeded.length}{" "}
							{stillNeeded.length === 1 ? "supply" : "supplies"} still needed
						</Button>
					)}
				</div>
				{job.booked && job.quantity === 1 && edit && !job.archived && !job.erased && (
					<Button
						data-property-trigger="receive"
						onClick={() => edit({ action: "receive" })}
					>
						Receive article
					</Button>
				)}
			</div>
			{!job.booked ? (
				<p className="client-hint">Book this work before receiving property.</p>
			) : job.quantity !== 1 ? (
				<p className="client-hint">
					Use Split off one above to track property on a single piece.
				</p>
			) : (
				<div className="property-columns">
					<div className="property-custody">
						<h3>
							In hand <span>({inHand.length})</span>
						</h3>
						{inHand.length ? (
							inHand.map((article) => (
								<Receipt key={article.id} {...{ article, job, edit }} />
							))
						) : (
							<p className="client-hint">No articles awaiting return.</p>
						)}
						{Boolean(returned.length) && (
							<details className="property-disclosure" data-property-history>
								<summary>Returned articles ({returned.length})</summary>
								<div className="property-custody">
									{returned.map((article) => (
										<Receipt key={article.id} {...{ article, job }} />
									))}
								</div>
							</details>
						)}
						{(stock.length > 0 || (edit && !job.archived && !job.erased)) && (
							<>
								<h3>Studio cloth</h3>
								{stock.map((article) => (
									<Receipt key={article.id} {...{ article, job, edit }} />
								))}
								{edit && !job.archived && !job.erased && (
									<Button
										variant="outline"
										data-property-trigger="stock"
										onClick={() => edit({ action: "stock" })}
									>
										Add studio cloth
									</Button>
								)}
							</>
						)}
					</div>
					<div className="property-supplies">
						<h3 tabIndex={-1} data-property-supplies>
							Lining and essentials
						</h3>
						{!job.supplies.some((s) => s.name.toLowerCase() === "lining") && (
							<p className="client-hint">Lining · Not checked</p>
						)}
						{[...stillNeeded, ...otherSupplies].map((s) => (
							<div
								className="property-supply"
								key={s.name}
								data-property-supply={s.name}
								tabIndex={-1}
							>
								<p>
									<strong>{s.name}</strong>
									<span className="property-owner">
										{s.provider && s.provider + " · "}
										<b
											className={
												s.state === "Still needed"
													? "text-warning-foreground"
													: undefined
											}
										>
											{s.state}
										</b>
									</span>
								</p>
								{edit && !job.erased && (
									<Button
										variant="ghost"
										aria-label={"Update " + s.name}
										data-property-trigger={"supply-" + s.name}
										onClick={() => edit({ action: "supply", supply: s })}
									>
										Update
									</Button>
								)}
							</div>
						))}
						{edit && !job.erased && (
							<Button
								variant="outline"
								data-property-trigger="supply"
								onClick={() => edit({ action: "supply" })}
							>
								Add supply
							</Button>
						)}
					</div>
				</div>
			)}
		</section>
	);
}
