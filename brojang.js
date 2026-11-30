/* ==========================================================================
   brojangOS mod layer
   Installs the bundled app pack, seeds desktop icons and wires the Aero shell.
   ========================================================================== */
(function () {
	"use strict";

	const MOD_TAG = "brojangOS";
	const PACK_VERSION = "7.1.4";

	/* Files in appdata/ that make up the brojangOS preinstall pack. */
	const MOD_APPS = (window.brojangAppsList || [
		"store", "games", "paint", "minesweeper", "solitaire", "snake", "tetris", "2048",
		"pong", "breakout", "sudoku", "tictactoe", "memory", "space-invaders",
		"connect4", "command-prompt", "task-manager", "control-panel", "weather",
		"sticky-notes", "about", "eaglercraft-1.5.2", "eaglercraft-1.8",
		"eaglercraft-1.8-wasm", "eaglercraft-1.12.2",
		"eaglercraft-1.12.2-wasm", "eaglercraft-26.2"
	]).slice();

	/* name in appdata, label on the desktop */
	const DESKTOP_PINS = [
		["games", "Games"],
		["eaglercraft-1.8", "Eaglercraft 1.8"],
		["minesweeper", "Minesweeper"],
		["paint", "Paint"],
		["store", "App Store"],
		["files", "Files"],
		["settings", "Settings"]
	];

	function ready() {
		return (
			typeof window.getFileNamesByFolder === "function" &&
			typeof window.createFile === "function" &&
			typeof window.getFileByPath === "function" &&
			typeof window.toTitleCase === "function" &&
			window.memory && window.memory.root && window.CurrentUsername
		);
	}

	function appFile(name) {
		return window.toTitleCase(name) + ".app";
	}

	async function installOne(name, force) {
		try {
			const file = appFile(name);
			const existing = await window.getFileByPath("Apps/" + file);
			if (existing && !force) return existing.id || true;

			const res = await fetch("appdata/" + name + ".html", { cache: "no-store" });
			if (!res.ok) throw new Error("HTTP " + res.status);
			const html = await res.text();
			return await window.createFile("Apps/", window.toTitleCase(name), "app", html);
		} catch (err) {
			console.warn(`[${MOD_TAG}] Could not install "${name}":`, err);
			return null;
		}
	}

	const seededUsers = new Set();
	const seedRunning = new Set();

	async function seedDesktop() {
		const user = window.CurrentUsername || "user";
		try {
			if (seededUsers.has(user) || seedRunning.has(user)) return;
			seedRunning.add(user);
			const current = await window.getFileNamesByFolder("Desktop");
			if (!Array.isArray(current)) return;
			const existing = new Set(current.map(f => String(f.name).toLowerCase()));
			let unresolved = 0;

			for (const [name, label] of DESKTOP_PINS) {
				if (existing.has((label + ".lnk").toLowerCase())) continue;
				const app = await window.getFileByPath("Apps/" + appFile(name));
				if (!app || !app.id) { unresolved++; continue; }
				const payload = "data:application/json;base64," +
					btoa(JSON.stringify({ open: app.id }));
				await window.createFile("Desktop/", label + ".lnk", false, payload);
			}
			/* Retry on later ticks if the bundled pack was not installed yet. */
			if (unresolved === 0) seededUsers.add(user);
			else return;
			if (typeof window.genDesktop === "function") window.genDesktop();
		} catch (err) {
			console.warn(`[${MOD_TAG}] Desktop pinning failed:`, err);
		} finally {
			seedRunning.delete(user);
		}
	}

	const packUsers = new Set();
	const packRunning = new Set();

	async function ensurePack() {
		const user = window.CurrentUsername;
		try {
			if (!user) return;
			/* Never install the pack behind the login overlay. */
			const login = document.getElementById("loginmod");
			const boot = document.getElementById("edison");
			if ((login && login.open) || (boot && boot.open)) return;
			if (packUsers.has(user) || packRunning.has(user)) return;
			packRunning.add(user);

			const files = await window.getFileNamesByFolder("Apps");
			const have = new Set((files || []).map(f => String(f.name).toLowerCase()));
			const packKey = "brojang_pack_version:" + user;
			let force = false;
			try { force = localStorage.getItem(packKey) !== PACK_VERSION; } catch (e) {}
			let installed = 0;

			/* These are our own bundled, reviewed apps — never prompt mid-pack. */
			window.__brojangSilentInstall = true;
			try {
				for (const name of MOD_APPS) {
					if (!force && have.has(appFile(name).toLowerCase())) continue;
					const ok = await installOne(name, force);
					if (ok) installed++;
				}
			} finally {
				window.__brojangSilentInstall = false;
			}
			packUsers.add(user);
			try {
				localStorage.setItem(packKey, PACK_VERSION);
				localStorage.setItem("brojang_pack_version", PACK_VERSION);
			} catch (e) {}

			if (installed && typeof window.genTaskBar === "function") window.genTaskBar();
			await seedDesktop();

			if (installed) console.log(`[${MOD_TAG}] Installed ${installed} bundled app(s).`);
		} catch (err) {
			console.warn(`[${MOD_TAG}] App pack check failed:`, err);
		} finally {
			packRunning.delete(user);
		}
	}

	/* ---------------- Aero shell wiring ---------------- */

	window.brojangStartFilter = function (query) {
		const q = String(query || "").trim().toLowerCase();
		const deck = document.getElementById("appsindeck");
		if (!deck) return;
		let shown = 0;
		deck.querySelectorAll(".app-shortcut").forEach(el => {
			const name = (el.querySelector(".appname")?.textContent || "").toLowerCase();
			const match = !q || name.includes(q);
			el.style.display = match ? "" : "none";
			if (match) shown++;
		});
		let empty = document.getElementById("brojangStartEmpty");
		if (q && shown === 0) {
			if (!empty) {
				empty = document.createElement("div");
				empty.id = "brojangStartEmpty";
				empty.style.cssText = "padding:16px 10px;opacity:.6;font-size:12px;text-align:center;grid-column:1/-1";
				empty.textContent = "No programs match your search.";
				deck.appendChild(empty);
			}
			empty.style.display = "";
		} else if (empty) {
			empty.style.display = "none";
		}
	};

	function refreshUserChip() {
		const el = document.getElementById("brojangStartUser");
		if (el) el.textContent = window.CurrentUsername || "brojang";
	}

	function wireShell() {
		const start = document.getElementById("startbtnwrap");
		if (start) {
			start.addEventListener("click", () => {
				refreshUserChip();
				const input = document.getElementById("brojangStartSearch");
				if (input) {
					input.value = "";
					window.brojangStartFilter("");
				}
			});
		}

		const net = navigator.onLine;
		if (!net) {
			const btn = document.getElementById("searchbtnwrap");
			if (btn) btn.title = "Offline — installed apps still work";
		}

		refreshUserChip();
		document.addEventListener("keydown", e => {
			if (e.key === "Escape") {
				const input = document.getElementById("brojangStartSearch");
				if (input) input.value = "";
				window.brojangStartFilter("");
			}
		});
	}

	/* ---------------- boot ---------------- */

	function whenReady(fn, tries = 180) {
		if (ready()) { fn(); return; }
		if (tries <= 0) return;
		setTimeout(() => whenReady(fn, tries - 1), 500);
	}

	if (document.readyState === "loading") {
		document.addEventListener("DOMContentLoaded", wireShell);
	} else {
		wireShell();
	}

	async function applySavedAccent() {
		try {
			const accent = await window.getSetting("accent");
			if (accent) document.documentElement.style.setProperty("--colors-accent", accent);
		} catch (e) {}
	}

	whenReady(() => {
		/* Let the original boot routine paint first. */
		applySavedAccent();
		setTimeout(ensurePack, 1800);
		/* Handle login completion and user switches after boot. */
		setInterval(() => {
			ensurePack()
				.then(() => seedDesktop())
				.catch(() => {});
		}, 4000);
	});

	window.brojangEnsurePack = ensurePack;
})();
