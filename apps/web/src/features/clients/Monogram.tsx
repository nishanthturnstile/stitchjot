// A visual landmark only. Names and relationships remain the source of identity.
export function Monogram({ name }: { name: string }) {
	const words = name.trim().split(/\s+/);
	const initials = (words.length > 1 ? [words[0]!, words.at(-1)!] : words)
		.map((word) => Array.from(word)[0])
		.join("");
	return (
		<span className="client-mark" aria-hidden>
			{initials}
		</span>
	);
}
