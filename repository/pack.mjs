import { readFileSync as read, writeFileSync as write } from "node:fs";
let html = read("dist/index.html", "utf8");
html = html
  .replace(
    /<script\b[^>]*src="([^"]+)"[^>]*><\/script>/g,
    (_, path) =>
      '<script type="module">' +
      read("dist/" + path.replace(/^\//, ""), "utf8").replace(
        /<\/script/gi,
        "<\\/script",
      ) +
      "</script>",
  )
  .replace(
    /<link\b[^>]*href="([^"]+\.css)"[^>]*>/g,
    (_, path) =>
      "<style>" + read("dist/" + path.replace(/^\//, ""), "utf8") + "</style>",
  );
const notices = read("LICENSE", "utf8") + "\n\n" + ["react", "react-dom", "scheduler", "dxf-writer"].map(pkg => pkg + "\n" + read(`node_modules/${pkg}/LICENSE`, "utf8")).join("\n\n");
write("dist/LICENSE.txt", notices);
write("dist/Perfora.html", html.replace("</body>", () => `<script type="text/plain" id="third-party-licenses">${notices}</script></body>`));

