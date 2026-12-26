import { LockKeyhole } from "lucide-react";
import { labels, type Details } from "./model";
const fields = [
	"occasion",
	"design",
	"fit",
	"cloth",
	"instructions",
	"notes",
] as const;

type WorkNotes = Pick<Details, (typeof fields)[number]>;
export function hasNotes(data: WorkNotes, skipDesign = false) {
	return fields.some((k) => (!skipDesign || k !== "design") && data[k]);
}
export function Notes({
	data,
	skipDesign = false,
}: {
	data: WorkNotes;
	skipDesign?: boolean;
}) {
	if (!hasNotes(data, skipDesign)) return null;
	return (
		<dl className="job-notes">
			{fields.map(
				(k) =>
					(!skipDesign || k !== "design") &&
					data[k] && (
						<div key={k}>
							<dt>
								{k === "notes" && <LockKeyhole aria-hidden />}
								{labels[k]}
							</dt>
							<dd>{data[k]}</dd>
						</div>
					),
			)}
		</dl>
	);
}
