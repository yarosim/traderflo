/* First-party campaign capture. Reads utm_* from the query string, keeps them
   and document.referrer in sessionStorage (not a cookie), and copies them into
   hidden fields named utm and source on every form. No network requests. */
(function () {
  var KEY = "traderflo_attr";
  var NAMES = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"];
  var cap = function (s, n) { return String(s || "").slice(0, n); };
  var stored = {};
  try { stored = JSON.parse(sessionStorage.getItem(KEY) || "{}") || {}; } catch (e) { stored = {}; }
  if (!stored.utm) stored.utm = {};
  var params = new URLSearchParams(location.search);
  var fresh = false;
  NAMES.forEach(function (name) {
    var v = params.get(name);
    if (v) { stored.utm[name] = cap(v, 200); fresh = true; }
  });
  if (document.referrer && !stored.referrer) { stored.referrer = cap(document.referrer, 500); fresh = true; }
  if (fresh) { try { sessionStorage.setItem(KEY, JSON.stringify(stored)); } catch (e) {} }
  var utm = new URLSearchParams();
  NAMES.forEach(function (name) { if (stored.utm[name]) utm.set(name, stored.utm[name]); });
  var utmVal = utm.toString();
  var sourceVal = stored.referrer || "";
  document.querySelectorAll("form").forEach(function (form) {
    [["utm", utmVal], ["source", sourceVal]].forEach(function (pair) {
      var input = form.querySelector('input[type="hidden"][name="' + pair[0] + '"]');
      if (!input) {
        input = document.createElement("input");
        input.type = "hidden";
        input.name = pair[0];
        form.appendChild(input);
      }
      input.value = pair[1];
    });
  });

  var bar = document.getElementById("cta-bar");
  if (!bar) return;
  var onScroll = function () {
    var doc = document.documentElement;
    var max = doc.scrollHeight - window.innerHeight;
    var show = max > 80 && window.scrollY / max >= 0.4;
    bar.hidden = !show;
    document.body.classList.toggle("cta-open", show);
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll);
  onScroll();
})();
