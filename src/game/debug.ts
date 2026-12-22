// Fast playtest hooks. They stay off unless the page URL has ?debug=1.
export function debugEnabled(): boolean {
    return new URLSearchParams(location.search).get("debug") === "1";
}
