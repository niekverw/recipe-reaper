// The app's own origin is baked into the link: clicked on a recipe site, it must still open this server.
export const BOOKMARKLET_HREF = `javascript:(function(){const target='${window.location.origin}/add-recipe?url='+encodeURIComponent(window.location.href);window.open(target,'_blank');})();`
