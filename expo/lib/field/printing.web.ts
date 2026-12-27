// The browser build prints through a window of its own, so only the page is printed and not the app around it.
export const canPrint = true;
export const canShare = false;

export async function printPage(html: string): Promise<"ok" | "missing" | "failed"> {
  const frame = document.createElement("iframe");
  frame.style.position = "fixed";
  frame.style.width = "0";
  frame.style.height = "0";
  frame.style.border = "0";
  frame.setAttribute("data-testid", "print-frame");
  frame.srcdoc = html;
  document.body.appendChild(frame);
  return new Promise((resolve) => {
    frame.onload = () => {
      try {
        frame.contentWindow?.focus();
        frame.contentWindow?.print();
        resolve("ok");
      } catch {
        resolve("failed");
      }
      setTimeout(() => frame.remove(), 60000);
    };
  });
}

export async function sharePage(html: string, _title: string): Promise<"ok" | "missing" | "failed"> {
  return printPage(html);
}
