import { test, expect } from "@playwright/test";
import { fixture } from "./fixtures";
for (const role of ["ADMIN", "COLLABORATOR", "USER"] as const) for (const theme of ["light", "dark"]) {
  test(`${role} persisted calendar in ${theme}`, async ({ page }) => {
    const en = theme === "dark";
    await page.clock.setFixedTime(new Date("2026-11-06T12:00:00Z"));
    await fixture(page, role, theme, en ? "en" : "fr");
    const entry = (id: string, status: string, day: string) => ({
      id, sessionId: id, userId: "fixture-account", selectedSlotId: role === "USER" ? `${id}-slot` : null,
      status, title: id, description: "Calendar details", organizer: { id: "fixture-account", firstName: "Mohamed", lastName: "Rami" },
      groups: [{ id: "fixture-group", name: "Shared group" }, { id: "second-group", name: "Second group" }],
      slots: [{ id: `${id}-slot`, label: "Selected slot", startsAt: `${day}T09:00:00Z`, endsAt: `${day}T10:30:00Z` }],
    });
    await page.route("**/api/v1/calendar/me?*", route => route.fulfill({ json: { items: [entry("Completed training", "COMPLETED", "2026-11-04"), entry("Future training", "UPCOMING", "2026-11-07"), entry("History training", "COMPLETED", "2026-10-04"), entry("Cancelled training", "CANCELLED", "2026-11-08")], nextCursor: null } }));
    const prefix = role === "USER" ? "/app" : role === "ADMIN" ? "/admin" : "/collaborator";
    await page.goto(role === "COLLABORATOR" ? prefix : prefix + "/calendar");
    if(role!=="USER"){
      await expect(page.getByRole("button",{name:en?"Refresh":"Actualiser",exact:true})).toBeEnabled();
      await page.locator(".workspace-content").evaluate(node=>node.scrollTo({top:0}));
      await page.screenshot({path:test.info().outputPath("calendar-controls.png"),fullPage:true});
    }
    const event = (title: string) => page.locator("article").filter({ has: page.getByRole("heading", { name: title, exact: true }) });
    if (role === "USER") {
      await expect(page.getByText(en ? "No sessions on this day." : "Aucune séance ce jour-là.")).toBeVisible();
      await page.locator('[data-day="2026-11-04"]').click();
      await expect(event("Completed training")).toContainText(en ? "Completed" : "Achevée");
      await expect(event("Future training")).toHaveCount(0);
      await page.locator('[data-day="2026-11-07"]').click();
      await expect(event("Future training")).toBeVisible();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(page.getByRole("combobox")).toHaveCount(0);
      expect(await page.locator(".workspace-content").evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
      return;
    }

    await expect(page.getByText(en ? "No sessions on this day" : "Aucune séance pour cette journée",{exact:true})).toBeVisible();
    await expect(event("Completed training")).toHaveCount(0);
    await expect(page.getByRole("heading",{name:en?"Upcoming sessions":"Séances à venir",exact:true})).toHaveCount(0);
    await page.locator('[data-day="2026-11-04"]').click();
    await expect(event("Completed training")).toHaveAttribute("data-state","PAST");
    await expect(event("Completed training")).toContainText(en?"Past":"Passée");
    await expect(event("Future training")).toHaveCount(0);
    await page.locator('[data-day="2026-11-07"]').click();
    await expect(event("Future training")).toHaveAttribute("data-state","UPCOMING");
    await expect(event("Completed training")).toHaveCount(0);
    await page.locator('[data-day="2026-11-08"]').click();
    await expect(event("Cancelled training")).toHaveAttribute("data-state","CANCELLED");
    await expect(event("History training")).toHaveCount(0);
    const view=page.getByRole("combobox",{name:en?"View":"Vue",exact:true});
    await view.selectOption("week");await expect(page.locator('button[aria-pressed]')).toHaveCount(7);
    await expect(event("Future training")).toHaveCount(0);
    await view.selectOption("day");await expect(page.locator('button[aria-pressed]')).toHaveCount(1);
    await page.getByRole("button",{name:en?"Today":"Aujourd’hui",exact:true}).click();
    await expect(page.locator('[data-day="2026-11-06"]')).toHaveAttribute("aria-pressed","true");
    await view.selectOption("month");
    await page.locator('[data-day="2026-11-04"]').click();
    const group=page.getByRole("combobox",{name:en?"Group":"Groupe",exact:true});await group.selectOption("second-group");
    await page.getByRole("button",{name:en?"Refresh":"Actualiser",exact:true}).click();
    await expect(page.getByRole("button",{name:en?"Refresh":"Actualiser",exact:true})).toBeEnabled();
    await expect(group).toHaveValue("second-group");await expect(page.locator('[data-day="2026-11-04"]')).toHaveAttribute("aria-pressed","true");
    await event("Completed training").getByRole("button").click();
    await expect(page.getByRole("dialog")).toContainText("Calendar details");await page.keyboard.press("Escape");
    expect(await page.locator(".workspace-content").evaluate(node=>node.scrollWidth-node.clientWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: test.info().outputPath("calendar.png"), fullPage: true });
  });
}

for(const role of ["ADMIN","COLLABORATOR"] as const)test(`${role} corrects past slots and advances live status across shared groups`,async({page},info)=>{
 await page.clock.install({time:new Date("2026-12-06T11:59:59Z")});await page.emulateMedia({reducedMotion:"reduce"});
 await fixture(page,role,"dark","en");
 const shared={id:"shared",sessionId:"shared",userId:"fixture-account",selectedSlotId:null,status:"UPCOMING",title:"Shared multiday session",description:"All dates",organizer:{id:"fixture-account",firstName:"Coach",lastName:"Test"},groups:[{id:"one",name:"Group One"},{id:"two",name:"Group Two"}],slots:[{id:"past",label:"Yesterday slot",startsAt:"2026-12-05T16:30:00Z",endsAt:"2026-12-05T18:00:00Z"},{id:"today",label:"Today slot",startsAt:"2026-12-06T12:00:00Z",endsAt:"2026-12-06T12:00:05Z"},{id:"tomorrow",label:"Tomorrow slot",startsAt:"2026-12-07T12:00:00Z",endsAt:"2026-12-07T13:30:00Z"}]};
 await page.route("**/api/v1/calendar/me?*",route=>route.fulfill({json:{items:[shared,shared],nextCursor:null}}));
 await page.goto(role==="ADMIN"?"/admin/calendar":"/collaborator");
 const card=page.locator("article").filter({has:page.getByRole("heading",{name:shared.title,exact:true})});
 await expect(card).toHaveCount(1);await expect(card).toContainText("Today slot");await expect(card).not.toContainText("Yesterday slot");
 await page.clock.runFor(1000);await expect(card).toHaveAttribute("data-state","IN_PROGRESS");
 await page.clock.runFor(5000);await expect(card).toHaveAttribute("data-state","PAST");
 await page.locator('[data-day="2026-12-05"]').click();await expect(card).toHaveAttribute("data-state","PAST");await expect(card).toContainText("Yesterday slot");await expect(card).not.toContainText("Tomorrow slot");
 await expect(page.locator('[data-day="2026-12-05"] [aria-label="1 sessions"]')).toHaveCount(1);
 await page.getByRole("combobox",{name:"Group",exact:true}).selectOption("two");
 await page.locator('[data-day="2026-12-07"]').click();await expect(card).toContainText("Tomorrow slot");await expect(card).toHaveCount(1);
 await page.screenshot({path:info.outputPath("filtered-calendar.png"),fullPage:true});
});
