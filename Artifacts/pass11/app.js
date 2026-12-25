/* Browser-only presentation of the deterministic Pass 10 output. */
(() => {
  const scenarios = window.RENTPILOT_DEMO.scenarios;
  const fields = [
    ["monthly_rent", "Monthly rent"],
    ["deposit_amount", "Security deposit"],
    ["application_fee", "Application fee"],
    ["deposit_timing", "Deposit timing"],
  ];
  const sourceLabels = { listing: "Listing", message: "Message", lease: "Lease excerpt" };
  const statusLabels = { confirmed_agreement: "Terms agree", discrepancy: "Discrepancy", unknown: "Unanswered" };
  const questions = {
    monthly_rent: "Which monthly rent will appear in the final signed lease?",
    deposit_amount: "What deposit amount, if any, is required, and where is it written?",
    application_fee: "Is there an application fee, and how much is it?",
    deposit_timing: "Is a deposit due before or after an in-person tour?",
  };
  const state = { scenario: 0, field: "monthly_rent" };
  const byId = (id) => document.getElementById(id);
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  function renderSourceText(container, source, quote) {
    const text = source.text;
    if (!quote || !text.includes(quote)) {
      container.textContent = text;
      return;
    }
    const start = text.indexOf(quote);
    container.append(document.createTextNode(text.slice(0, start)));
    container.append(el("mark", "evidence-mark", quote));
    container.append(document.createTextNode(text.slice(start + quote.length)));
  }

  function render() {
    const scenario = scenarios[state.scenario];
    const switcher = byId("scenario-switch");
    switcher.replaceChildren();
    scenarios.forEach((option, index) => {
      const button = el("button", "scenario-button", option.title);
      button.type = "button";
      button.setAttribute("aria-pressed", String(index === state.scenario));
      button.append(el("small", "", option.subtitle));
      button.addEventListener("click", () => {
        state.scenario = index;
        state.field = "monthly_rent";
        render();
        switcher.children[index].focus();
      });
      switcher.append(button);
    });

    const active = scenario.comparisons[state.field];
    const sourceGrid = byId("source-grid");
    sourceGrid.replaceChildren();
    scenario.sources.forEach((source, index) => {
      const card = el("article", "source-card");
      const head = el("div", "source-head");
      head.append(el("span", "source-index", String(index + 1).padStart(2, "0")));
      head.append(el("h3", "", sourceLabels[source.kind]));
      card.append(head);
      const content = el("p", "source-copy");
      const evidence = active.evidence.find((item) => item.source_id === source.id);
      renderSourceText(content, source, evidence?.quote);
      card.append(content);
      if (!evidence) card.append(el("p", "source-absence", "No supported quote for the selected term."));
      sourceGrid.append(card);
    });

    const list = byId("comparison-list");
    list.replaceChildren();
    fields.forEach(([key, label], index) => {
      const comparison = scenario.comparisons[key];
      const row = el("button", "comparison-row" + (key === state.field ? " is-active" : ""));
      row.type = "button";
      row.setAttribute("aria-pressed", String(key === state.field));
      const text = el("span", "row-text");
      text.append(el("strong", "", label));
      text.append(el("small", "", comparison.values.length ? comparison.values.join(" / ") : "No supported amount"));
      row.append(text);
      row.append(el("span", `status status-${comparison.status}`, statusLabels[comparison.status]));
      row.addEventListener("click", () => {
        state.field = key;
        render();
        list.children[index].focus();
      });
      list.append(row);
    });

    const detail = byId("evidence-detail");
    detail.replaceChildren();
    const fieldLabel = fields.find(([key]) => key === state.field)[1];
    detail.append(el("h3", "", `${fieldLabel}: ${statusLabels[active.status]}`));
    if (active.status === "unknown") detail.append(el("p", "detail-note", "The supplied sources do not establish one agreed value."));
    if (active.evidence.length === 0) detail.append(el("p", "detail-note", "No exact supporting quote was found in these excerpts."));
    active.evidence.forEach((item) => {
      const evidence = el("blockquote", "quote-card");
      evidence.append(el("p", "", `“${item.quote}”`));
      evidence.append(el("cite", "", `${sourceLabels[item.source_kind]} · ${item.value}`));
      detail.append(evidence);
    });

    const costList = byId("cost-list");
    costList.replaceChildren();
    fields.slice(0, 3).forEach(([key, label]) => {
      const comparison = scenario.comparisons[key];
      const line = el("div", "cost-line");
      line.append(el("span", "", label));
      line.append(el("strong", "", comparison.status === "confirmed_agreement" ? comparison.values[0] : "Unresolved"));
      costList.append(line);
    });
    const total = byId("cost-total");
    total.replaceChildren();
    const subtotal = scenario.costs.confirmed_amounts_subtotal;
    const totalLine = el("div", "total-line");
    totalLine.append(el("span", "", "Agreed amounts subtotal"));
    totalLine.append(el("strong", "", subtotal ?? "Not available"));
    total.append(totalLine);
    total.append(el("p", "cost-note", "Rent + deposit + application fee only when all three amounts agree across the supplied text. Other charges and payment dates may be unknown."));

    const questionList = byId("question-list");
    questionList.replaceChildren();
    fields.forEach(([key]) => {
      if (scenario.comparisons[key].status !== "confirmed_agreement") questionList.append(el("li", "", questions[key]));
    });
    questionList.append(el("li", "", "Who is authorized to offer this rental, and can you tour the exact unit before paying?"));
    if (questionList.children.length === 1) questionList.append(el("li", "", "Are there any other charges or payment dates missing from these excerpts?"));
  }
  render();
})();
