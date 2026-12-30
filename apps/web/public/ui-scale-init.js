(function () {
  try {
    var saved = window.localStorage.getItem("ledger_ui_scale");
    var preset =
      saved === "compact" || saved === "balanced" || saved === "default"
        ? saved
        : "balanced";
    document.documentElement.setAttribute("data-ui-scale", preset);
  } catch (_err) {
    document.documentElement.setAttribute("data-ui-scale", "balanced");
  }
})();
