import { opensFastening, type Path } from "./dictionary";

export function Guide({ path: p }: { path: Path }) {
	const loop = p.basis === "Full round";
	const open = opensFastening(p);
	const view =
		p.view + " view" + (p.side === "both" ? "" : " · wearer’s " + p.side);
	const flip =
		p.side !== "both" && (p.side === "right") !== (p.view === "back");
	return (
		<figure className="body-tape">
			<svg
				className="body-diagram"
				viewBox="-4 2 108 116"
				role="img"
				aria-label={p.label + " · " + view + " · " + p.basis + " · " + p.method}
			>
				<g
					transform={flip ? "translate(100 0) scale(-1 1)" : undefined}
					stroke="currentColor"
					fill="var(--background)"
					strokeLinejoin="round"
				>
					{p.bottom ? (
						<>
							<path d="M20 10H80V110H53L50 55L47 110H20Z" />
							<path
								fill="none"
								d="M20 19H80M50 10V55 M20 77H47 M53 77H80"
								strokeDasharray="2 2"
							/>
						</>
					) : (
						<>
							<path
								d={
									p.view === "back"
										? "M38 10Q50 20 62 10L76 16L98 36L82 46L80 44V110H20V44L18 46L2 36L24 16Z"
										: "M38 10Q50 42 62 10L76 16L98 36L82 46L80 44V110H20V44L18 46L2 36L24 16Z"
								}
							/>
							<path
								fill="none"
								d="M24 16Q40 35 20 44M76 16Q60 35 80 44M50 26V110M20 49H80M20 72H80M58 110L64 55L69 110"
								strokeDasharray="2 2"
							/>
						</>
					)}
					<path
						d={p.path}
						stroke="var(--primary)"
						strokeWidth="3"
						strokeLinecap="round"
						fill="none"
						ref={(el) => {
							if (!el) return;
							for (const [i, length] of [0, el.getTotalLength()].entries()) {
								const point = el.getPointAtLength(length);
								el.parentElement
									?.querySelectorAll("circle")
									[i]?.setAttribute(
										"transform",
										"translate(" + point.x + " " + point.y + ")",
									);
							}
						}}
					/>
					<circle r="3" />
					{!loop && <circle fill="currentColor" r="2" />}
				</g>
			</svg>
			<figcaption className="space-y-2">
				<strong>
					{p.basis === "Flat" ? "Flat width only" : p.basis} · {view}
				</strong>
				<p>
					{loop ? "○ Start and finish at the same mark" : "○ Start · ● End"}
				</p>
				<p>{p.method}</p>
				<div className="sample-method">
					<p>
						{open
							? "Open the fastening for this path."
							: "Fasten and align the edges."}{" "}
						Smooth gently. Keep the shaping.{" "}
						{p.basis !== "Reserve" &&
							"Exclude seam margins and count overlap once."}
					</p>
					<p>
						Repeat within {p.limit} mm · class {p.limit === 5 ? "L" : "G"}
					</p>
				</div>
			</figcaption>
		</figure>
	);
}
