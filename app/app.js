/* study app —— 手写渲染，无框架、无构建。
 * 契约见 design §5。工具不显示对错、不判完成、不提示未答。 */
(function () {
  "use strict";

  var ROUND_ID = decodeURIComponent(
    (location.pathname.split("/").filter(Boolean).pop() || "")
  );
  var paper = document.getElementById("paper");
  var footer = document.getElementById("footer");
  var titleEl = document.getElementById("title");
  var roundEl = document.getElementById("round");

  var answers = {};       // item.id -> string
  var controls = [];      // 所有可编辑控件
  var saveTimer = null;
  var dirty = false;
  var revealTimer = null;
  var revealDone = false;

  // ---------------------------------------------------------------- 工具
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function inlineMarkdown(s) {
    var h = escapeHtml(s);
    h = h.replace(/`([^`]+)`/g, "<code>$1</code>");
    h = h.replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
    h = h.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<i>$2</i>");
    return h;
  }

  function el(tag, className, html) {
    var n = document.createElement(tag);
    if (className) n.className = className;
    if (html != null) n.innerHTML = html;
    return n;
  }

  function countWords(text) {
    var m = String(text || "").match(/[A-Za-z0-9]+(?:['\u2019-][A-Za-z0-9]+)*/g);
    return m ? m.length : 0;
  }

  function say(text) {
    footer.textContent = text || "";
  }

  // ---------------------------------------------------------------- 落盘
  function flush() {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    dirty = false;
    var snapshot = {};
    Object.keys(answers).forEach(function (k) {
      snapshot[k] = answers[k];
    });
    fetch("/api/answer/" + ROUND_ID, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ answers: snapshot })
    })
      .then(function (r) {
        return r.json().catch(function () {
          throw new Error("服务返回 " + r.status);
        });
      })
      .then(function (j) {
        if (!j.ok) throw new Error(j.error || "未知错误");
        say("");
      })
      .catch(function (e) {
        say("保存失败：" + e.message);
      });
  }

  function scheduleSave() {
    dirty = true;
    say("");
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 300);
  }

  function beaconFlush() {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    if (!dirty) return;
    dirty = false;
    try {
      var blob = new Blob([JSON.stringify({ answers: answers })], {
        type: "application/json"
      });
      navigator.sendBeacon("/api/answer/" + ROUND_ID, blob);
    } catch (e) {
      /* 窗口关闭时的尽力而为 */
    }
  }

  window.addEventListener("pagehide", beaconFlush);
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "hidden") beaconFlush();
  });

  // ---------------------------------------------------------------- 渲染
  function renderMeta(round) {
    titleEl.textContent = round.title || "";
    roundEl.textContent = round.round_id;
    document.title = round.title || round.round_id;
  }

  var BLANK_RE = /_{2,}/;

  // 题干里的横线直接就地作答。
  // 用 contenteditable 的 inline span 而不是 <input>：<input> 是单行，答案一长
  // 就只能横向滚动、看不全；span 会自然换行，答案始终整段可见。
  var BLANK_GHOST = "\u00a0\u00a0";   // 空横线的可见宽度：真的文本节点，不是伪元素
                                         // （伪元素里浏览器不画光标，点了像没反应）

  function blankValue(span) {
    return span.textContent.replace(/\u00a0/g, "");
  }

  function makeInlineBlank(item) {
    var span = el("span", "blank");
    span.setAttribute("contenteditable", "plaintext-only");
    span.setAttribute("role", "textbox");
    span.setAttribute("aria-label", "在此填空");
    span.spellcheck = false;
    span.textContent = answers[item.id] || BLANK_GHOST;

    // 不要动选区：焦点交给浏览器，光标按点击位置落下。
    // （早先版本在这里全选占位符，结果选中高亮被误当成「又粗又不闪的光标」。）

    span.addEventListener("input", function () {
      answers[item.id] = blankValue(span);
      scheduleSave();
    });

    // 填空是一个答案，不是一个段落：回车不换行
    span.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        e.preventDefault();
        span.blur();
      }
    });

    span.addEventListener("blur", function () {
      var value = blankValue(span);
      if (value.trim() === "") {
        span.textContent = BLANK_GHOST;
        answers[item.id] = "";
      } else if (span.textContent !== value) {
        // 失焦后把占位空格清掉，横线宽度只跟答案本身走
        span.textContent = value;
      }
      scheduleSave();
    });

    controls.push(span);
    return span;
  }

  function setEnabled(el, on) {
    if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") {
      el.disabled = !on;
      return;
    }
    el.setAttribute("contenteditable", on ? "plaintext-only" : "false");
    if (!on && document.activeElement === el) el.blur();
  }

  function spanHtml(html) {
    var n = document.createElement("span");
    n.innerHTML = html;
    return n;
  }

  // 返回 { head, blank }；blank 为 null 表示该题不内联（走独立作答区）
  function buildPrompt(item, index) {
    var head = el("div", "prompt");
    head.appendChild(el("span", "num", (index + 1) + "."));
    head.appendChild(document.createTextNode(" "));

    if (item.type === "fill") {
      var m = BLANK_RE.exec(item.prompt);
      if (m) {
        var blank = makeInlineBlank(item);
        head.appendChild(spanHtml(inlineMarkdown(item.prompt.slice(0, m.index))));
        head.appendChild(blank);
        head.appendChild(spanHtml(inlineMarkdown(item.prompt.slice(m.index + m[0].length))));
        head.className = "prompt has-blank";
        return { head: head, blank: blank };
      }
    }

    head.appendChild(spanHtml(inlineMarkdown(item.prompt)));
    return { head: head, blank: null };
  }

  function buildAnswer(item) {
    var wrap = el("div", "answer");

    if (item.type === "choice") {
      var list = el("div", "options");
      item.options.forEach(function (opt, idx) {
        var label = el("label", "option");
        var input = document.createElement("input");
        input.type = "radio";
        input.name = "opt-" + item.id;
        input.value = opt;
        input.checked = answers[item.id] === opt;
        input.addEventListener("change", function () {
          answers[item.id] = opt;
          scheduleSave();
        });
        var letter = el("span", "letter", String.fromCharCode(65 + idx));
        var text = el("span", "option-text", escapeHtml(opt));
        label.appendChild(input);
        label.appendChild(letter);
        label.appendChild(text);
        list.appendChild(label);
        controls.push(input);
      });
      wrap.appendChild(list);
      return wrap;
    }

    if (item.type === "fill") {
      var input = document.createElement("input");
      input.type = "text";
      input.className = "fill";
      input.value = answers[item.id] || "";
      input.autocomplete = "off";
      input.spellcheck = false;
      input.placeholder = "";
      input.addEventListener("input", function () {
        answers[item.id] = input.value;
        scheduleSave();
      });
      wrap.appendChild(input);
      controls.push(input);
      return wrap;
    }

    var isEssay = item.type === "essay";
    var ta = document.createElement("textarea");
    ta.className = "prose " + (isEssay ? "essay" : "sentence");
    ta.value = answers[item.id] || "";
    ta.spellcheck = false;
    ta.rows = isEssay ? 12 : 3;
    ta.addEventListener("input", function () {
      answers[item.id] = ta.value;
      if (isEssay) updateCount();
      scheduleSave();
    });
    wrap.appendChild(ta);
    controls.push(ta);

    if (isEssay) {
      var meta = el("div", "answer-meta");
      var counter = el("span", "counter", "0 词");
      meta.appendChild(counter);
      if (typeof item.min_words === "number") {
        meta.appendChild(el("span", "min", "· 下限 " + item.min_words + " 词"));
      }
      wrap.appendChild(meta);
      function updateCount() {
        counter.textContent = countWords(ta.value) + " 词";
      }
      updateCount();
    }

    return wrap;
  }

  function renderItem(item, index) {
    var node = el("section", "item");
    node.setAttribute("data-id", item.id);

    var built = buildPrompt(item, index);
    node.appendChild(built.head);

    if (item.type === "sentence" && item.target) {
      node.appendChild(el("p", "hint", "要求：" + inlineMarkdown(item.target)));
    }
    if (item.type === "essay" && item.min_words) {
      node.appendChild(el("p", "hint", "至少 " + item.min_words + " 词；不检查、不阻断。"));
    }

    // fill 已内联到题干横线上，就不再另起一条横线
    if (!built.blank) node.appendChild(buildAnswer(item));
    return node;
  }

  // ---------------------------------------------------------------- 动画
  function revealAll() {
    if (revealDone) return;
    revealDone = true;
    if (revealTimer) {
      clearTimeout(revealTimer);
      revealTimer = null;
    }
    var nodes = paper.querySelectorAll(".item");
    for (var i = 0; i < nodes.length; i++) nodes[i].classList.add("shown");
    controls.forEach(function (c) {
      setEnabled(c, true);
    });
  }

  function revealSequence() {
    var nodes = paper.querySelectorAll(".item");
    var reduce =
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || !nodes.length) {
      revealAll();
      return;
    }
    var i = 0;
    function step() {
      if (i >= nodes.length) {
        revealDone = true;
        controls.forEach(function (c) {
          setEnabled(c, true);
        });
        return;
      }
      nodes[i].classList.add("shown");
      // 揭晓到哪一题，就放开哪一题的输入
      var local = nodes[i].querySelectorAll("input, textarea, .blank");
      for (var k = 0; k < local.length; k++) setEnabled(local[k], true);
      i += 1;
      revealTimer = setTimeout(step, 210);
    }
    step();
  }

  // 动画期间点击任意处立即展开（不吞掉点击，只提前展开）
  document.addEventListener("mousedown", function () {
    if (!revealDone) revealAll();
  });

  // ---------------------------------------------------------------- 启动
  function fail(text) {
    paper.innerHTML = "";
    paper.appendChild(el("p", "message", escapeHtml(text)));
  }

  fetch("/api/round/" + ROUND_ID)
    .then(function (r) {
      if (r.status === 404) throw new Error("这一轮题目不存在（round_id: " + ROUND_ID + "）");
      if (!r.ok) throw new Error("读取题目失败：" + r.status);
      return r.json();
    })
    .then(function (payload) {
      var round = payload.round;
      if (!round || !Array.isArray(round.items)) {
        throw new Error("题目数据不完整");
      }
      var result = payload.result;
      if (result && Array.isArray(result.items)) {
        result.items.forEach(function (it) {
          answers[it.id] = typeof it.your_answer === "string" ? it.your_answer : "";
        });
      }
      renderMeta(round);
      paper.innerHTML = "";
      round.items.forEach(function (item, idx) {
        paper.appendChild(renderItem(item, idx));
      });
      controls.forEach(function (c) {
        setEnabled(c, false);
      });
      revealSequence();
    })
    .catch(function (e) {
      fail(e.message + "。请让 agent 重新 inject 一轮题目。");
    });
})();
