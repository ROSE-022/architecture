/* =========================================================
   PORTFOLIO · 交互逻辑（原生 CSS 分屏滚动 + GSAP/ScrollTrigger）
   设计：单页 7 屏全屏分屏 · 每次只显示一个部分 · 滑动即整屏切换
   - Hero 横向轮播（唯一自带自动播放 + 持续缩放）
   - 标题逐字滑入 + 模糊；正文随滚动柔和渐显（均触发一次，不与分屏抢夺）
   - 不使用 Lenis / 滚动视差，避免与 scroll-snap 抢夺导致卡顿
   - 右侧 7 段进度点随滚动高亮当前分屏
   ========================================================= */

(function () {
  "use strict";

  var doc = document;
  var reduceMotion =
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var hasGSAP = !!window.gsap;
  var hasST = !!(window.gsap && window.ScrollTrigger);

  doc.body.classList.add("loaded");

  /* ---------- 平滑滚动到目标（原生，配合 scroll-snap / 降级） ---------- */
  function scrollToTarget(target) {
    var el = typeof target === "string" ? doc.querySelector(target) : target;
    if (el) el.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
  }

  /* ---------- 进度点高亮 ---------- */
  function markActive(id) {
    doc.querySelectorAll(".side-dots a").forEach(function (d) {
      d.classList.toggle("is-active", d.getAttribute("data-target") === id);
    });
  }

  /* ---------- 整屏平滑滑行（premium glide，节奏对齐文字入场） ----------
     原生 scroll-snap 的吸附是瞬间跳格、太快 → 缺乏高级感。
     改为 JS 接管：每次明确滑动仅平滑滑行一格，缓动曲线与标题/正文入场一致——
     easeOutCubic（GSAP power3.out：先走后减速、从容落定，无越界、无回弹），
     方向同为「下一屏从底部升入 / 从下往上浮现」。放慢到 ~2.2s 更显从容。
     仅在桌面且非 reduced-motion 启用；启用时给 <html> 加 .snap-controlled 关闭原生 snap，避免双重吸附。 */
  var SNAP = (function () {
    var panels = [].slice.call(doc.querySelectorAll(".panel"));
    if (panels.length < 2) return null;
    var enabled = window.matchMedia("(min-width: 861px)").matches && !reduceMotion;
    if (!enabled) return null;

    doc.documentElement.classList.add("snap-controlled");
    var current = 0;
    var animating = false;
    var lastTrigger = 0;
    var DURATION = 2200; // ms，整屏滑行时长（放慢 → 与文字优雅浮现同节奏、更从容）

    function clamp(i) { return Math.max(0, Math.min(panels.length - 1, i)); }
    // 与文字入场同源的曲线 easeOutCubic（= GSAP power3.out）：先走后减速、落定即停，无回弹
    function easeOutCubic(t) {
      return 1 - Math.pow(1 - t, 3);
    }

    function goTo(i) {
      i = clamp(i);
      var now = Date.now();
      if (animating || now - lastTrigger < 350) return; // 锁定，过滤惯性连发
      if (i === current) return;
      lastTrigger = now;
      animating = true;
      var startY = window.pageYOffset;
      var targetY = panels[i].offsetTop;
      var dist = targetY - startY;
      var t0 = null;
      function step(ts) {
        if (t0 === null) t0 = ts;
        var p = Math.min(1, (ts - t0) / DURATION);
        window.scrollTo({ top: startY + dist * easeOutCubic(p), left: 0, behavior: "auto" });
        if (p < 1) requestAnimationFrame(step);
        else { animating = false; current = i; }
      }
      requestAnimationFrame(step);
    }

    function nearest() {
      var y = window.pageYOffset + window.innerHeight / 2;
      var idx = 0;
      for (var k = 0; k < panels.length; k++) if (panels[k].offsetTop <= y) idx = k;
      current = idx;
    }

    // 滚轮：一次明确方向 = 一格（拦截默认滚动，由脚本逐帧滑行）
    window.addEventListener("wheel", function (e) {
      if (animating) { e.preventDefault(); return; }
      if (Math.abs(e.deltaY) < 12) return;
      e.preventDefault();
      goTo(current + (e.deltaY > 0 ? 1 : -1));
    }, { passive: false });

    // 键盘：方向键 / 空格 / Home / End
    window.addEventListener("keydown", function (e) {
      if (animating) return;
      var k = e.key;
      if (k === "ArrowDown" || k === "PageDown" || k === " ") { e.preventDefault(); goTo(current + 1); }
      else if (k === "ArrowUp" || k === "PageUp") { e.preventDefault(); goTo(current - 1); }
      else if (k === "Home") { e.preventDefault(); goTo(0); }
      else if (k === "End") { e.preventDefault(); goTo(panels.length - 1); }
    });

    // 兜底：拖动滚动条 / 触控板惯性后，同步当前分屏索引
    window.addEventListener("scroll", function () { if (!animating) nearest(); }, { passive: true });

    return { goTo: goTo };
  })();
  if (SNAP) window.__snapTo = SNAP.goTo;

  /* ---------- 8.6 带锚点进入（从详情页「返回作品总览」回到对应作品分屏） ----------
     详情页返回链接形如 ../index.html#work-1；首页加载时需直接定位到该分屏，
     而非默认停在首屏。若启用 SNAP，先静默滚到目标分屏并校正当前索引；
     否则（移动端 / reduced-motion）原生锚点已能定位，scroll 事件也会校正 current。 */
  (function restoreHashPanel() {
    var hash = window.location.hash;
    if (!hash || hash.length < 2) return;
    var target = doc.getElementById(hash.slice(1));
    if (!target || !target.classList.contains("panel")) return;
    function locate() {
      window.scrollTo({ top: target.offsetTop, left: 0, behavior: "auto" });
    }
    if (doc.readyState === "complete") locate();
    else window.addEventListener("load", locate);
  })();

  /* ---------- 内部锚点：优先走平滑滑行到目标分屏（菜单 / 头像 / 品牌） ---------- */
  doc.addEventListener("click", function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href^="#"]') : null;
    if (!a) return;
    var href = a.getAttribute("href");
    if (!href || href.length < 2) return;
    var id = href.slice(1);
    if (!doc.getElementById(id)) return; // 仅拦截页面内分屏锚点
    // 计算目标分屏的序号，交给滑行控制器
    var panels = doc.querySelectorAll(".panel");
    var idx = -1;
    for (var i = 0; i < panels.length; i++) if (panels[i].id === id) { idx = i; break; }
    e.preventDefault();
    markActive(id);
    if (window.__snapTo && idx >= 0) window.__snapTo(idx);
    else scrollToTarget("#" + id);
  });

  /* ---------- 1. 汉堡菜单（覆盖式全屏菜单） ---------- */
  var toggle = doc.getElementById("nav-toggle");
  var menu = doc.getElementById("mobile-menu");
  if (toggle && menu) {
    function openMenu() {
      menu.classList.add("open");
      toggle.classList.add("open");
      toggle.setAttribute("aria-expanded", "true");
    }
    function closeMenu() {
      menu.classList.remove("open");
      toggle.classList.remove("open");
      toggle.setAttribute("aria-expanded", "false");
    }
    toggle.addEventListener("click", function () {
      if (menu.classList.contains("open")) closeMenu(); else openMenu();
    });
    menu.querySelectorAll("a").forEach(function (a) {
      a.addEventListener("click", closeMenu);
    });
  }

  /* ---------- 2. 导航滚动态（深色透明 → 轻微毛玻璃） ---------- */
  var nav = doc.getElementById("nav");
  if (nav) {
    var onScrollNav = function () {
      if (window.scrollY > window.innerHeight * 0.6) nav.classList.add("nav--scrolled");
      else nav.classList.remove("nav--scrolled");
    };
    window.addEventListener("scroll", onScrollNav, { passive: true });
    onScrollNav();
  }

  /* ---------- 3. 右侧 7 段进度点：当前分屏高亮 ---------- */
  (function initDots() {
    var panels = doc.querySelectorAll(".panel");
    var dots = doc.querySelectorAll(".side-dots a");
    if (!dots.length) return;
    function setActive(id) {
      dots.forEach(function (d) {
        d.classList.toggle("is-active", d.getAttribute("data-target") === id);
      });
    }
    if ("IntersectionObserver" in window) {
      var io = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (en) {
            if (en.isIntersecting && en.intersectionRatio > 0.5) setActive(en.target.id);
          });
        },
        { threshold: [0.5] }
      );
      panels.forEach(function (p) { io.observe(p); });
    }
    dots.forEach(function (d) {
      d.addEventListener("click", function () { setActive(d.getAttribute("data-target")); });
    });
    setActive("home");
  })();

  /* ---------- 4. Hero 轮播（唯一自带自动播放）：层叠交叉淡入淡出 ----------
     不再做整屏横向推拉（满屏侧向位移易致眩晕「眼花」），改为安静的叠化转场：
     每张幻灯片绝对层叠铺满视口，仅用 opacity 交叉淡入淡出，配持续的 Ken Burns 缓放，
     视线无需跟随大幅横向运动，更贴合留白编辑风、不再别扭。 */
  function initCarousel() {
    var track = doc.querySelector(".hero__track");
    if (!track) return;
    var slides = [].slice.call(track.children);
    var n = slides.length;
    if (n < 2) return;
    var dur = 1.4, hold = 4200; // 单次叠化 1.4s，停留 4200ms 后再切下一张

    // 初始：仅首张可见（其余隐藏，避免加载前露出错位切片）
    slides.forEach(function (s, i) { gsap.set(s, { autoAlpha: i === 0 ? 1 : 0 }); });
    if (reduceMotion) return; // 静态显示首图，缩放由 CSS 持续播放

    var idx = 0;
    window.setInterval(function () {
      var next = (idx + 1) % n;
      // 当前淡出、下一张淡入，两段略微重叠 → 柔和叠化而非生硬替换
      gsap.to(slides[idx], { autoAlpha: 0, duration: dur, ease: "power1.inOut" });
      gsap.to(slides[next], { autoAlpha: 1, duration: dur, ease: "power1.inOut" });
      idx = next;
    }, hold);
  }

  /* ---------- 5. 滚动入场（每个分屏一条 timeline，元素按 delay 类绝对时序依次浮现） ----------
     设计要点：
     · 同一分屏内的所有 .reveal 元素合并到「一条 timeline」里，按 delay-X 解析出的
       绝对时间点排布（delay-1→0s, delay-2→0.2s, delay-3→0.4s），按钮(.work-panel__cta)
       直接写死 at=2.0s，稳稳最后出现（用户多次反馈按钮出场比标签快，故显式延迟 ~2s）。
       顺序由时间线结构硬性保证，不受各元素独立触发时机差异影响。
     · 触发器用整个 .panel 且 start:"top 38%"：面板几乎落定（约 62% 进入视口）才播放，
       避免 start 过早（如 top 88%）在「面板刚探头」时就播完，导致用户看到的是已就绪画面、
       错以为按钮「一下子就出来了 / 比标签快」。
     · 不再使用 initCharTitles（逐字模糊）：它与 .reveal 作用于同一批标题、双触发打架，
       是之前出场顺序错乱的根因；标题统一走此处优雅的从下至上淡入。 */
  function initReveal() {
    var panels = doc.querySelectorAll(".panel");
    if (!panels.length) {
      // 详情页等非分屏页面没有 .panel：
      // 用【一条 master timeline 串联全部区块】，只挂一个 ScrollTrigger（在第一个区块上）。
      // GSAP timeline 天然串行 → 保证 ①标题区 完全播完 → ②设计思路 → ③画廊，严格按序。
      // 区块内元素仍按 delay-X 类排布相对时序（每级 +0.2s）。
      var detailSections = doc.querySelectorAll(
        ".detail__head, .detail__concept, .detail__gallery"
      );
      if (detailSections.length) {
        var masterTL = gsap.timeline({
          scrollTrigger: { trigger: detailSections[0], start: "top 75%", once: true }
        });
        var baseTime = 0; // 追踪当前时间线位置，用于区块间留出视觉间隔
        // 区块 3（画廊 / 完整作品展示）作为压轴：登场更从容、元素浮现更慢（用户要求「再慢一点」）
        var GAP_DEFAULT = 0.4;   // 区块间默认间隔
        var DUR_DEFAULT = 0.8;   // 区块内元素默认浮现时长
        var DUR_GALLERY = 1.5;   // 画廊元素浮现更慢
        var PRE_GALLERY = 0.6;   // 画廊作为压轴，开场前额外缓冲，拉开与设计思路的呼吸感
        detailSections.forEach(function (sec) {
          var isGallery = sec.classList.contains("detail__gallery");
          if (isGallery) baseTime += PRE_GALLERY; // 画廊晚一点、更从容地登场
          var items = sec.querySelectorAll(".reveal");
          if (!items.length) return;
          var dur = isGallery ? DUR_GALLERY : DUR_DEFAULT;
          items.forEach(function (el) {
            var d = el.className.match(/delay-(\d+)/);
            var at = baseTime + (d ? (parseInt(d[1], 10) - 1) * 0.2 : 0);
            masterTL.fromTo(
              el,
              { autoAlpha: 0, y: 24 },
              { autoAlpha: 1, y: 0, duration: dur, ease: "power2.out" },
              at
            );
          });
          // 该区块最后一个元素的结束时间 + 间隔 → 下一个区块的起始基准
          baseTime = masterTL.duration() + GAP_DEFAULT;
        });
      } else {
        // 兜底：无已知区块容器的非分屏页，逐元素独立显现
        doc.querySelectorAll(".reveal").forEach(function (el) {
          var d = el.className.match(/delay-(\d+)/);
          var at = d ? (parseInt(d[1], 10) - 1) * 0.2 : 0;
          gsap.timeline({
            scrollTrigger: { trigger: el, start: "top 85%", once: true }
          }).fromTo(
            el,
            { autoAlpha: 0, y: 24 },
            { autoAlpha: 1, y: 0, duration: 0.8, ease: "power2.out" },
            at
          );
        });
      }
      return;
    }
    panels.forEach(function (panel) {
      var items = panel.querySelectorAll(".reveal");
      if (!items.length) return; // Hero 等分屏无 .reveal，跳过
      var tl = gsap.timeline({
        scrollTrigger: { trigger: panel, start: "top 38%", once: true }
      });
      items.forEach(function (el) {
        var at, dur = 0.8, y = 24, ease = "power2.out"; // 默认浮现参数；作品大图单独放慢、加深位移
        if (el.classList.contains("work-panel__cta")) {
          // 「查看项目」按钮：明确延迟约 2 秒出现，稳稳排在标签/名称/简介之后，
          // 不再依赖 delay-4 的级差（用户多次反馈按钮出场比标签快，这里直接写死时间线位置消除歧义）
          at = 2.0;
        } else {
          var d = el.className.match(/delay-(\d+)/);
          at = d ? (parseInt(d[1], 10) - 1) * 0.2 : 0; // 每级 0.2s，错落更明显、更易感知
        }
        if (el.classList.contains("detail__figure")) {
          // 作品分屏大图：作为视觉主体，浮现更慢、更从容（用户要求「再慢一点」）
          // 放慢时长 + 加大位移 + 更柔的缓出曲线，让大图在分屏落定后继续缓缓升起，明显区别于「一下子出来」
          // 大图比首个文字早 1s 起步(at=-1.0)；dur=2.8 → -1.0+2.8=1.8s 落定
          at = -1.0; dur = 2.8; y = 40; ease = "power1.out";
        }
        tl.fromTo(
          el,
          { autoAlpha: 0, y: y },
          { autoAlpha: 1, y: 0, duration: dur, ease: ease },
          at
        );
      });
    });
  }

  /* ---------- 7. 降级：无 GSAP/ScrollTrigger 时用原生 IntersectionObserver ---------- */
  function fallbackReveal() {
    var els = doc.querySelectorAll(".reveal");
    if (!("IntersectionObserver" in window)) {
      els.forEach(function (e) { e.classList.add("in"); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); }
      });
    }, { threshold: 0.15 });
    els.forEach(function (e) { io.observe(e); });
  }
  function showStatic(selector) {
    doc.querySelectorAll(selector).forEach(function (el) { el.style.opacity = 1; });
  }

  /* ---------- 8.5 画廊空位自动隐藏：本地图缺失（如只上传 3 张）则隐藏该图位 ----------
     画廊图位用 <img> 指向本地文件；若用户未上传某张（404 / 加载失败），
     对应 <figure> 会被隐藏，其余图位自动上移补位，无需改动 HTML 结构。
     仅作用于 .detail__gallery 内的 .detail__figure（封面 .detail__cover 不受影响）。 */
  function hideMissingGalleryFigures() {
    doc.querySelectorAll(".detail__gallery .detail__figure img").forEach(function (img) {
      function hide() {
        var fig = img.closest(".detail__figure");
        if (fig) fig.style.display = "none";
      }
      if (img.complete) {
        if (img.naturalWidth === 0) hide(); // 已加载完但尺寸为 0 = 资源缺失
      } else {
        img.addEventListener("error", hide); // 异步加载失败
      }
    });
  }

  /* ---------- 8. 启动 ---------- */
  if (hasST) {
    gsap.registerPlugin(ScrollTrigger);

    initCarousel();

    if (reduceMotion) {
      gsap.set(".reveal, .hero__brand, .hero__scroll", { autoAlpha: 1 });
    } else {
      initReveal();
      // Hero 品牌入场：与下方 .reveal 同方向同曲线 —— 从下至上渐显（autoAlpha 0→1、y 56→0、power2.out），幅度更大、更慢（2s > 下方 0.7s）
      gsap.fromTo(".hero__brand", { autoAlpha: 0, y: 56 }, { autoAlpha: 1, y: 0, duration: 2, delay: 0.4, ease: "power2.out" });
      gsap.fromTo(".hero__scroll", { opacity: 0 }, { opacity: 1, duration: 1, delay: 1.0 });
    }

    // 图片加载后刷新滚动触发点
    window.addEventListener("load", function () { ScrollTrigger.refresh(); });
  } else {
    fallbackReveal();
    if (hasGSAP) gsap.set(".hero__brand, .hero__scroll", { autoAlpha: 1 });
    else showStatic(".hero__brand, .hero__scroll");
  }

  /* ---------- 9. Scroll 指引：点击平滑滑行到下一屏（关于，序号 1） ---------- */
  var scrollBtn = doc.querySelector(".hero__scroll");
  if (scrollBtn) {
    scrollBtn.addEventListener("click", function () {
      if (window.__snapTo) window.__snapTo(1);
      else scrollToTarget("#about");
    });
  }

  hideMissingGalleryFigures();

})();
