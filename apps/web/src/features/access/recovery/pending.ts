// Never persist an action body, generation marker, password or code.
const key = "pending-recovery";
export const pendingSheet = {
	get: () => sessionStorage.getItem(key) ?? undefined,
	start: (id: string) => sessionStorage.setItem(key, id),
	clear: (id?: string) => {
		if (!id || id === sessionStorage.getItem(key))
			sessionStorage.removeItem(key);
	},
};
