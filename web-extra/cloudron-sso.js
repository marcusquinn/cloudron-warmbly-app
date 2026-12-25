// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: 2026 Marcus Quinn
//
// Cloudron package addition to the Warmbly dashboard's sign-in screen.
//
// On Warmbly v0.9.40+, the initial sign-in screen lists provider choices and
// already renders the native "Continue with <provider>" OIDC button. When that
// native button is present and the instance has not been claimed yet
// (`cloudron_first_owner`), this appends the first-owner notice without
// duplicating the button.
//
// On older Warmbly builds (or the email form step) where only the email input
// form is shown, this adds "Continue with <provider>" and the Cloudron/first-
// owner notice using the same flow as the dashboard (POST /v1/auth/oidc/begin,
// keep the binding in sessionStorage, go to the provider). If upstream markup
// changes and neither target is found, it does nothing and the upstream flow
// remains.
(function () {
	"use strict";

	var MARK = "data-cloudron-sso";
	var BINDING_KEY = "sso_binding"; // web/src/lib/api/client/auth/beginSSO.ts
	var env = window.__WARMBLY_ENV__ || {};
	var api = String(env.API_URL || "").replace(/\/+$/, "");
	var config = null;

	if (!api || !window.fetch || !window.MutationObserver) return;

	function onLoginRoute() {
		return /^\/auth\/(login|register)\/?$/.test(window.location.pathname);
	}

	function normalizeText(text) {
		return String(text || "").replace(/\s+/g, " ").trim();
	}

	function matchesButtonText(button, expected) {
		var spans = button.querySelectorAll("span");
		for (var i = 0; i < spans.length; i++) {
			if (normalizeText(spans[i].textContent) === expected) return true;
		}
		return normalizeText(button.textContent) === expected;
	}

	function nativeOidcButton(label) {
		var upstreamLabel = (config.provider_labels && config.provider_labels.oidc) || "single sign-on";
		var expected = ["Continue with " + upstreamLabel];
		if (label !== upstreamLabel) expected.push("Continue with " + label);
		var buttons = document.querySelectorAll('button[type="button"]');
		for (var i = 0; i < buttons.length; i++) {
			var button = buttons[i];
			if (button.closest("[" + MARK + "]")) continue;
			for (var j = 0; j < expected.length; j++) {
				if (matchesButtonText(button, expected[j])) return button;
			}
		}
		return null;
	}

	function emailForm() {
		var input = document.querySelector('form input[type="email"][autocomplete~="webauthn"]');
		return input ? input.closest("form") : null;
	}

	function firstOwnerText(label) {
		return "New instance: the first person to sign in with " + label + " becomes its owner and admin. No email or password needed.";
	}

	function begin(button, hint) {
		button.disabled = true;
		fetch(api + "/v1/auth/oidc/begin", { method: "POST", headers: { Accept: "application/json" } })
			.then(function (res) {
				if (!res.ok) throw new Error("begin " + res.status);
				return res.json();
			})
			.then(function (data) {
				if (!data || !data.url) throw new Error("no url");
				try { sessionStorage.setItem(BINDING_KEY, data.binding || ""); } catch (e) { /* the exchange will say so */ }
				window.location.href = data.url;
			})
			.catch(function () {
				button.disabled = false;
				hint.textContent = "Couldn't start the sign-in. Try again, or enter your email and choose Continue.";
			});
	}

	function renderProviderNotice(oidcButton, label) {
		if (!config.cloudron_first_owner) return;
		var list = oidcButton.parentNode;
		if (!list || !list.parentNode) return;
		if (list.parentNode.querySelector("[" + MARK + "]")) return;

		var notice = document.createElement("p");
		notice.setAttribute(MARK, "notice");
		notice.setAttribute("role", "status");
		notice.className = "mt-3 text-[13.5px] leading-5 text-slate-500";
		notice.textContent = firstOwnerText(label);
		list.parentNode.insertBefore(notice, list.nextSibling);
	}

	function render() {
		if (!config || !onLoginRoute()) return;

		var label = (config.provider_labels && config.provider_labels.oidc) || "Cloudron";
		var oidcButton = nativeOidcButton(label);
		if (oidcButton) {
			renderProviderNotice(oidcButton, label);
			return;
		}

		var form = emailForm();
		if (!form || !form.parentNode || form.parentNode.querySelector("[" + MARK + "]")) return;

		var block = document.createElement("div");
		block.setAttribute(MARK, "");
		block.className = "space-y-3";

		var divider = document.createElement("div");
		divider.className = "flex items-center gap-3";
		var line1 = document.createElement("div");
		line1.className = "h-px flex-1 bg-slate-200";
		var or = document.createElement("span");
		or.className = "text-[10px] uppercase tracking-[0.14em] text-slate-400";
		or.textContent = "or";
		var line2 = line1.cloneNode();
		divider.appendChild(line1);
		divider.appendChild(or);
		divider.appendChild(line2);

		var button = document.createElement("button");
		button.type = "button";
		button.className = "w-full h-10 rounded-md border border-slate-200 text-[13px] font-medium text-slate-700 hover:bg-slate-50 focus:border-sky-400 focus:ring-2 focus:ring-sky-100 transition-colors disabled:opacity-50";
		button.textContent = "Continue with " + label;

		var hint = document.createElement("p");
		hint.className = "text-center text-[12.5px] text-slate-500";
		hint.textContent = config.cloudron_first_owner
			? firstOwnerText(label)
			: "Use your " + label + " account. No email or password needed.";

		button.addEventListener("click", function () { begin(button, hint); });

		block.appendChild(divider);
		block.appendChild(button);
		block.appendChild(hint);
		form.parentNode.insertBefore(block, form.nextSibling);
	}

	fetch(api + "/v1/auth/config", { headers: { Accept: "application/json" } })
		.then(function (res) { return res.ok ? res.json() : null; })
		.then(function (data) {
			if (!data || !data.providers || data.providers.indexOf("oidc") < 0) return;
			config = data;
			render();
			new MutationObserver(render).observe(document.body, { childList: true, subtree: true });
		})
		.catch(function () { /* no notice; the upstream flow is unchanged */ });
})();
