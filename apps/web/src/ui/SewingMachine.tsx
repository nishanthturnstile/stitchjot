import { memo } from "react";
// An original, decorative lockstitch machine. No remote asset or font requests.
export const SewingMachine = memo(function SewingMachine() {
	return (
		<svg
			viewBox="0 0 420 272"
			className="machine"
			aria-hidden="true"
			fill="none"
			stroke="currentColor"
			strokeWidth="3"
			strokeLinecap="round"
			strokeLinejoin="round"
		>
			<ellipse
				cx="209"
				cy="239"
				rx="183"
				ry="13"
				fill="#19265d"
				opacity=".15"
				stroke="none"
			/>
			<path
				stroke="#ef9969"
				strokeWidth="4"
				d="M13 194C-3 147 65 139 60 170S-7 179 34 212S145 227 151 178M250 27C177 4 117 46 121 95"
			/>
			<g fill="#ffc893">
				<path d="M234 26H280V60H234Z" />
				<path d="M228 23h57v6h-57zM228 55h57v6h-57z" />
				<path
					strokeWidth="1.5"
					d="m236 35 41 7m-41 0 41 7m-41-2 41-12m-41 17 41-7"
				/>
			</g>
			<path d="M257 22v-9M145 64V48h11v16" />
			<rect x="316" y="77" width="35" height="59" rx="12" fill="#b4c7fc" />
			<path
				fill="#fffaf1"
				d="M94 89q0-28 27-28h178q31 0 31 34v117h-96q17-19 15-49l-2-20q-3-20-22-20h-49q-23 0-23 29H94Z"
			/>
			<path fill="#b4c7fc" d="M94 92q0-31 28-31h22v91H94z" />
			<path d="M112 152v29m16-29v33h12m-18-17h11m-19 14v10M102 101h31m-31-8h31m-31-8h31" />
			<path d="M164 87h62m-62 10h39" strokeWidth="5" />
			<circle cx="285" cy="105" r="23" fill="#b4c7fc" />
			<circle cx="285" cy="105" r="15" fill="#fffaf1" />
			<path d="m285 104 6-10" />
			<rect x="271" y="147" width="28" height="42" rx="6" fill="#dfe7ff" />
			<path d="M285 156v24m-7-8h14" />
			<path fill="#b4c7fc" d="M73 196h253q14 0 14 14v17H64v-22q0-9 9-9Z" />
			<path fill="#fffaf1" d="M64 213h276v15H64z" />
			<path d="M80 229v6h30v-6m182 0v6h30v-6" />
			<path
				fill="#f7a478"
				d="M88 193h113q-20 9-26 31l-9 25-108-5 12-31q3-12 18-20Z"
			/>
			<path
				strokeDasharray="4 6"
				strokeWidth="2"
				d="M114 193q-16 6-22 23l-10 28m94-50q-15 8-20 27l-9 26"
			/>
			<g fill="#ffd4a6">
				<path d="M351 190h36v39h-36zM345 185h47v6h-47zM345 228h47v6h-47z" />
				<path
					d="m353 196 31 7m-31 0 31 7m-31 0 31 7m-31 0 31 6"
					strokeWidth="1.5"
				/>
			</g>
			<path
				strokeWidth="2"
				d="m56 73 4 9 9 4-9 4-4 10-4-10-9-4 9-4zm317 64v19m-9-10h18M200 152v14m-7-7h14"
			/>
		</svg>
	);
});
