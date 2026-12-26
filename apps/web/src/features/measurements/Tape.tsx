import type { Field } from "./dictionary";
export function Tape({ field: f }: { field: Field }) {
	const flip =
		f.side !== "both" && (f.side === "right") !== (f.view === "back");
	const lower = /^(outseam|crotch|thigh|knee|calf|ankle|heel|height)/.test(
		f.id,
	);
	const loop =
		/round|hip_full|bust_full|bust_upper|^underbust$|waist_natural/.test(
			f.id,
		) && !f.id.includes("arc");
	return (
		<figure className="body-tape">
			<svg
				role="img"
				aria-label={f.label + " · " + f.method}
				viewBox={lower ? "0 0 100 200" : "0 0 100 110"}
				className="body-diagram"
			>
				<g
					transform={flip ? "translate(100 0) scale(-1 1)" : undefined}
					stroke="currentColor"
					fill="none"
					strokeLinecap="round"
				>
					{f.view === "side" ? (
						<>
							<path
								d={
									f.id === "crotch_depth"
										? "M37 27 Q30 48 33 79 Q22 111 40 111 L77 111 78 163 94 163 87 99 Q84 92 60 91 L62 79 Q66 54 59 27Z"
										: "M37 27 Q30 48 32 79 Q24 99 38 112 L42 183 41 193 74 193 54 183 60 111 Q68 98 63 79 Q66 54 59 27Z"
								}
								fill="var(--background)"
							/>
							<path d="M28 79H68 M39 24 Q31 2 47 4 Q62 4 59 23 L50 26Z" />
							{f.id === "crotch_depth" && (
								<path d="M21 111H74M26 111V167M69 111V167" strokeWidth="2" />
							)}
						</>
					) : (
						<path
							d="M44 23 Q50 28 56 23 Q67 1 50 4 Q33 1 44 23 L43 27 29 33 Q24 35 21 65 L12 104 18 106 31 51 Q40 72 33 79 Q24 92 29 115 L36 182 27 194 H42 L50 111 58 194 H73 L64 182 71 115 Q76 92 67 79 Q60 72 69 51 L82 106 88 104 79 65 Q76 35 71 33 L57 27 56 23"
							fill="var(--background)"
						/>
					)}
					<path
						d="M22 27 H78 M28 49 H72 M34 73 H66 M29 94 H71 M50 28 V109"
						strokeDasharray="2 3"
						opacity=".55"
					/>
					{f.view === "front" && <path d="M39 52h2M59 52h2" strokeWidth="2" />}

					<path
						d={f.path}
						stroke="var(--primary)"
						strokeWidth="2.6"
						ref={(p) => {
							if (p) {
								const end = p.getPointAtLength(p.getTotalLength());
								p.nextElementSibling?.setAttribute(
									"transform",
									"translate(" + end.x + " " + end.y + ")",
								);
							}
						}}
					/>
					<circle r="2.2" fill="currentColor" />
					<circle
						cx={f.path.split(" ")[0]!.slice(1)}
						cy={f.path.split(" ")[1]}
						r="1.7"
						fill="var(--background)"
					/>
				</g>
			</svg>
			<figcaption className="space-y-2">
				<strong>
					{f.view} view{f.side !== "both" && " · wearer’s " + f.side}
				</strong>
				<p>
					{loop ? "○ Start and finish at the same mark." : "○ Start · ● End"}
				</p>
				<p>
					{f.method
						.replaceAll("HPS", "neck–shoulder join")
						.replaceAll("BPs", "bust points")
						.replaceAll("BP", "bust point")}
				</p>
				<details key={f.key}>
					<summary className="min-h-12 py-3 cursor-pointer">
						Landmarks and posture
					</summary>
					With permission mark HPS (natural neck and shoulder join), shoulder
					tips at arm joints, nape at back neck base, BP (supported bust point)
					and sides midway under arms. Use light fitted layers, usual support
					and normal breathing unless indicated. Flat and snug, no fingers or
					added ease.
				</details>
			</figcaption>
		</figure>
	);
}
