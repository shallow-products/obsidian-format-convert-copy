import { Platform } from "obsidian";
import { convertToDiscord } from "./discord";
import { convertToSlack } from "./slack";
import { convertToSlackMobileHtml } from "./slackMobile";
import { convertToSlackTexty } from "./slackTexty";
import { convertToTeamsHtml, convertToTeamsPlain } from "./teams";
import { convertToWhatsApp } from "./whatsapp";
import { FormatType } from "../types";

export interface ConvertedResult {
	text: string;
	html?: string;
	label: string;
	customMimeTypes?: Record<string, string>;
	/** Copy the HTML through a rendered selection on mobile (see CopyOptions in utils/clipboard). */
	renderedSelectionOnMobile?: boolean;
}

/**
 * Dispatcher to execute markdown conversions based on format type.
 * When running on mobile (iOS/Android) or when isMobile is explicitly true,
 * Slack format produces rich text/html to match mobile Slack's clipboard requirements.
 * On desktop, it produces slack/texty Quill Delta for 100% native block restoration.
 */
export function convertMarkdown(
	content: string,
	type: FormatType,
	isMobile: boolean = Platform.isMobile
): ConvertedResult {
	switch (type) {
		case "slack": {
			if (isMobile) {
				const html = convertToSlackMobileHtml(content);
				const plain = convertToSlack(content, { preserveMobileEmptyLines: true });
				return {
					text: plain,
					html,
					label: "Slack",
				};
			}
			const res = convertToSlackTexty(content);
			return {
				text: res.plain,
				label: "Slack",
				customMimeTypes: {
					"slack/texty": res.texty,
					"text/markdown": res.markdown,
				},
			};
		}
		case "discord":
			return {
				text: convertToDiscord(content),
				label: "Discord",
			};
		case "whatsapp":
			return {
				text: convertToWhatsApp(content),
				label: "WhatsApp",
			};
		case "teams":
			// The paste target picks the format. The Teams mobile app ignores text/html but reads the
			// native rich text that a rendered-selection copy writes; plain text is the last fallback.
			return {
				text: convertToTeamsPlain(content),
				html: convertToTeamsHtml(content, { textLists: isMobile }),
				label: "Microsoft Teams",
				renderedSelectionOnMobile: true,
			};
		case "raw":
			return {
				text: content,
				label: "Markdown",
			};
	}
}

export { convertToDiscord } from "./discord";
export { convertToSlack, convertToSlackHtml } from "./slack";
export { convertToSlackMobileHtml } from "./slackMobile";
export { convertToSlackTexty } from "./slackTexty";
export { convertToTeamsHtml, convertToTeamsPlain } from "./teams";
export { convertToWhatsApp } from "./whatsapp";
