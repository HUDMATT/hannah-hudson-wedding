(function () {
  const guestForm = document.querySelector("#guest-form");
  if (!guestForm) return;

  const $ = (selector) => document.querySelector(selector);
  const tableBody = $("#guest-table-body");
  const guestSearchForm = $("#guest-search-form");
  const guestSearch = $("#guest-search");
  const dashboard = $("#rsvp-dashboard");
  const rsvpTableBody = $("#rsvp-table-body");
  const rsvpSearch = $("#rsvp-search");
  const linkSelect = $("#link-guest-select");
  const memberEditorList = $("#member-editor-list");
  const missingInfoList = $("#missing-info-list");
  const photoReviewList = $("#photo-review-list");
  const approvedPhotoList = $("#approved-photo-list");
  let householdsCache = [];
  let rsvpsCache = [];
  let galleryCache = [];
  let approvedGalleryCache = [];

  async function apiJson(url, options = {}) {
    return HNW.apiJson(url, options);
  }

  function escapeHTML(value) {
    return String(value || "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[char]));
  }

  function mapHousehold(household) {
    return {
      id: household.id,
      household: household.household_name,
      name: household.primary_name,
      phone: household.phone,
      email: household.email,
      address: household.mailing_address,
      plusOnes: household.allowed_plus_ones,
      tags: household.tags,
      notes: household.notes,
      code: household.invite_code,
      missingFields: household.missing_fields || getMissingFields({
        phone: household.phone,
        email: household.email,
        address: household.mailing_address
      }),
      members: (household.guests || []).map((guest) => ({
        id: guest.id,
        name: guest.full_name,
        type: guest.guest_type || "adult"
      }))
    };
  }

  function mapRsvp(rsvp) {
    const attendees = rsvp.attendees || [];
    const attendingMembers = attendees.filter((attendee) => attendee.attendee_type !== "plus_one").map((attendee) => ({
      name: attendee.full_name,
      type: attendee.attendee_type || "adult"
    }));
    const plusOneAttendee = attendees.find((attendee) => attendee.attendee_type === "plus_one");
    return {
      householdId: rsvp.household_id,
      household: rsvp.household_name,
      code: rsvp.invite_code,
      status: rsvp.status,
      count: rsvp.status === "attending" ? attendees.length : 0,
      attendingMembers,
      plusOne: plusOneAttendee
        ? { attending: true, name: plusOneAttendee.full_name, type: "adult" }
        : { attending: false, name: "", type: "adult" },
      song: rsvp.song_request || "",
      notes: rsvp.notes || "",
      submittedAt: rsvp.submitted_at || rsvp.updated_at || ""
    };
  }

  function getMembers(guest) {
    const members = (guest.members || []).map((member) => {
      if (typeof member === "string") return { name: member, type: "adult" };
      return { id: member.id || "", name: member.name, type: member.type || "adult" };
    }).filter((member) => member.name);
    const primaryName = String(guest.name || "").trim();
    if (!primaryName) return members;

    const primaryKey = primaryName.replace(/\s+/g, " ").toLocaleLowerCase();
    const existingPrimary = members.find((member) =>
      member.name.trim().replace(/\s+/g, " ").toLocaleLowerCase() === primaryKey
    );
    return [
      { id: existingPrimary?.id || "", name: primaryName, type: "adult" },
      ...members.filter((member) =>
        member.name.trim().replace(/\s+/g, " ").toLocaleLowerCase() !== primaryKey
      )
    ];
  }

  function getAdditionalMembers(guest) {
    const primaryKey = String(guest.name || "").trim().replace(/\s+/g, " ").toLocaleLowerCase();
    return (guest.members || []).map((member) => {
      if (typeof member === "string") return { name: member, type: "adult" };
      return { id: member.id || "", name: member.name, type: member.type || "adult" };
    }).filter((member) => member.name && (
      !primaryKey || member.name.trim().replace(/\s+/g, " ").toLocaleLowerCase() !== primaryKey
    ));
  }

  function getMissingFields(guest) {
    return [
      ["Phone", guest.phone],
      ["Email", guest.email],
      ["Mailing address", guest.address]
    ].filter((field) => !String(field[1] || "").trim()).map((field) => field[0]);
  }

  function buildGuestInfoUrl(code) {
    const origin = window.location.origin === "null" ? "" : window.location.origin;
    return `${origin}/guest-info.html?code=${encodeURIComponent(code)}`;
  }

  function renderMemberEditor(members = []) {
    const editableMembers = members.length ? members : [{ id: "", name: "", type: "adult" }];
    memberEditorList.innerHTML = editableMembers.map((member) => `
      <div class="member-row">
        <input class="member-id" type="hidden" value="${escapeHTML(member.id || "")}">
        <label>Additional family member<input class="member-name" type="text" value="${escapeHTML(member.name)}" placeholder="Guest name"></label>
        <label>Type<select class="member-type">
          <option value="adult"${member.type !== "child" ? " selected" : ""}>Adult</option>
          <option value="child"${member.type === "child" ? " selected" : ""}>Child</option>
        </select></label>
        <button class="button button--ghost member-remove" type="button" aria-label="Remove member">Remove</button>
      </div>
    `).join("");
  }

  async function loadData() {
    const [guestResult, rsvpResult, galleryResult, approvedGalleryResult] = await Promise.allSettled([
      apiJson("/api/admin/guests"),
      apiJson("/api/admin/rsvps"),
      apiJson("/api/admin/gallery?status=pending"),
      apiJson("/api/admin/gallery?status=approved")
    ]);

    if (guestResult.status === "fulfilled") {
      householdsCache = (guestResult.value.households || []).map(mapHousehold);
    } else {
      tableBody.innerHTML = `<tr><td colspan="5">Could not load guests: ${escapeHTML(guestResult.reason.message || "Unknown error")}</td></tr>`;
    }

    if (rsvpResult.status === "fulfilled") {
      rsvpsCache = (rsvpResult.value.rsvps || []).map(mapRsvp);
    }

    if (galleryResult.status === "fulfilled") {
      galleryCache = galleryResult.value.assets || [];
    } else if (photoReviewList) {
      photoReviewList.innerHTML = `<div class="notice">Could not load photo review: ${escapeHTML(galleryResult.reason.message || "Unknown error")}</div>`;
    }

    if (approvedGalleryResult.status === "fulfilled") {
      approvedGalleryCache = approvedGalleryResult.value.assets || [];
    } else if (approvedPhotoList) {
      approvedPhotoList.innerHTML = `<div class="notice">Could not load approved photos: ${escapeHTML(approvedGalleryResult.reason.message || "Unknown error")}</div>`;
    }

    return {
      guestsLoaded: guestResult.status === "fulfilled",
      rsvpsLoaded: rsvpResult.status === "fulfilled",
      errors: [guestResult, rsvpResult]
        .filter((result) => result.status === "rejected")
        .map((result) => result.reason.message || "Unknown error")
    };
  }

  function getGuests() {
    return householdsCache;
  }

  function getRsvps() {
    return rsvpsCache;
  }

  function blankForm() {
    guestForm.reset();
    $("#guest-id").value = "";
    $("#guest-code").value = `FALL${Math.floor(100 + Math.random() * 900)}`;
    $("#guest-form-title").textContent = "Add guest";
    renderMemberEditor();
  }

  function renderGuests() {
    const guests = getGuests();
    if (!guests.length) {
      tableBody.innerHTML = `<tr><td colspan="5">No households have been added yet.</td></tr>`;
      linkSelect.innerHTML = "";
      return;
    }

    const query = guestSearch.value.trim().toLocaleLowerCase();
    const visibleGuests = guests.filter((guest) => {
      const searchableText = [
        guest.household,
        guest.name,
        guest.code,
        guest.phone,
        guest.email,
        guest.address,
        guest.tags,
        ...getMembers(guest).map((member) => member.name)
      ].join(" ").toLocaleLowerCase();
      return searchableText.includes(query);
    });

    if (!visibleGuests.length) {
      tableBody.innerHTML = `<tr><td colspan="5">No households match "${escapeHTML(guestSearch.value.trim())}".</td></tr>`;
    } else {
      tableBody.innerHTML = visibleGuests.map((guest) => {
        const members = getMembers(guest);
        const adultCount = members.filter((member) => member.type !== "child").length;
        const childCount = members.filter((member) => member.type === "child").length;
        return `
        <tr>
          <td data-label="Household"><strong>${escapeHTML(guest.household)}</strong><br>${escapeHTML(guest.name)}<br><small>${escapeHTML(guest.code)}</small></td>
          <td data-label="Contact">${escapeHTML(guest.phone || "No phone")}<br>${escapeHTML(guest.email || "No email")}<br><small>${escapeHTML(guest.address || "No address")}</small></td>
          <td data-label="Plus Ones">${guest.plusOnes || 0}<br><small>${adultCount} adult${adultCount === 1 ? "" : "s"} · ${childCount} child${childCount === 1 ? "" : "ren"}</small></td>
          <td data-label="Tags">${escapeHTML(guest.tags || "")}<br><small>${members.map((member) => `${escapeHTML(member.name)} (${member.type})`).join(", ")}</small></td>
          <td data-label="Actions"><div class="table-actions"><button class="button button--ghost" type="button" data-edit="${escapeHTML(guest.id)}">Edit</button><button class="button button--primary" type="button" data-delete="${escapeHTML(guest.id)}">Delete</button></div></td>
        </tr>
      `;
      }).join("");
    }

    linkSelect.innerHTML = guests.map((guest) => `<option value="${escapeHTML(guest.id)}">${escapeHTML(guest.household)} (${escapeHTML(guest.code)})</option>`).join("");
  }

  function renderDashboard() {
    const guests = getGuests();
    const rsvps = getRsvps();
    const attending = rsvps.filter((item) => item.status === "attending");
    const declined = rsvps.filter((item) => item.status === "declined");
    const invitedMembers = guests.flatMap(getMembers);
    const invitedTotal = invitedMembers.length + guests.reduce((sum, guest) => sum + Number(guest.plusOnes || 0), 0);
    const householdsInvited = guests.length;
    const attendingMembers = attending.flatMap((item) => item.attendingMembers || []);
    const attendingPlusOnes = attending.filter((item) => item.plusOne && item.plusOne.attending);
    const adultInvited = invitedMembers.filter((member) => member.type !== "child").length;
    const childInvited = invitedMembers.filter((member) => member.type === "child").length;
    const adultAttending = attendingMembers.filter((member) => member.type !== "child").length + attendingPlusOnes.length;
    const childAttending = attendingMembers.filter((member) => member.type === "child").length;
    const missingInfoCount = guests.filter((guest) => getMissingFields(guest).length > 0).length;
    const respondedHouseholdIds = new Set(rsvps.map((rsvp) => rsvp.householdId));

    dashboard.innerHTML = `
      <article class="card metric"><span class="card__label">Households invited</span><strong>${householdsInvited}</strong></article>
      <article class="card metric"><span class="card__label">Total invited</span><strong>${invitedTotal}</strong></article>
      <article class="card metric"><span class="card__label">Attending</span><strong>${attending.reduce((sum, item) => sum + Number(item.count || 0), 0)}</strong></article>
      <article class="card metric"><span class="card__label">Declined</span><strong>${declined.length}</strong></article>
      <article class="card metric"><span class="card__label">No response</span><strong>${Math.max(guests.filter((guest) => !respondedHouseholdIds.has(guest.id)).length, 0)}</strong></article>
      <article class="card metric"><span class="card__label">Missing info</span><strong>${missingInfoCount}</strong></article>
      <article class="card"><h3>Invited Breakdown</h3><ul class="summary-list"><li>Adults: ${adultInvited}</li><li>Children: ${childInvited}</li><li>Possible plus ones: ${guests.reduce((sum, guest) => sum + Number(guest.plusOnes || 0), 0)}</li></ul></article>
      <article class="card"><h3>Attending Breakdown</h3><ul class="summary-list"><li>Adults: ${adultAttending}</li><li>Children: ${childAttending}</li><li>Plus ones: ${attendingPlusOnes.length}</li></ul></article>
    `;
  }

  function renderRsvpTable() {
    const rsvpsByHousehold = new Map(getRsvps().map((rsvp) => [rsvp.householdId, rsvp]));
    const query = rsvpSearch.value.trim().toLocaleLowerCase();
    const rows = getGuests().map((guest) => ({
      guest,
      rsvp: rsvpsByHousehold.get(guest.id)
    })).filter(({ guest, rsvp }) => [
      guest.household,
      guest.name,
      guest.code,
      ...(rsvp?.attendingMembers || []).map((member) => member.name),
      rsvp?.plusOne?.name,
      rsvp?.song,
      rsvp?.notes,
      rsvp?.status
    ].join(" ").toLocaleLowerCase().includes(query));

    if (!rows.length) {
      rsvpTableBody.innerHTML = `<tr><td colspan="6">${getGuests().length ? "No RSVP details match your search." : "No households have been added yet."}</td></tr>`;
      return;
    }

    rsvpTableBody.innerHTML = rows.map(({ guest, rsvp }) => {
      const attendees = rsvp?.status === "attending"
        ? [
          ...(rsvp.attendingMembers || []).map((member) => `${member.name} (${member.type === "child" ? "child" : "adult"})`),
          ...(rsvp.plusOne?.attending ? [`${rsvp.plusOne.name} (plus one)`] : [])
        ]
        : [];
      const status = rsvp?.status === "attending"
        ? "Attending"
        : rsvp?.status === "declined" ? "Declined" : "No response";
      const statusClass = rsvp?.status === "attending"
        ? "attending"
        : rsvp?.status === "declined" ? "declined" : "pending";
      const submittedAt = rsvp?.submittedAt
        ? new Date(rsvp.submittedAt).toLocaleString()
        : "";

      return `
        <tr>
          <td data-label="Household"><strong>${escapeHTML(guest.household)}</strong><br>${escapeHTML(guest.name)}<br><small>${escapeHTML(guest.code)}</small></td>
          <td data-label="Status"><span class="rsvp-status rsvp-status--${statusClass}">${status}</span></td>
          <td data-label="Attending guests">${attendees.length ? attendees.map(escapeHTML).join("<br>") : "—"}</td>
          <td data-label="Song request">${escapeHTML(rsvp?.song || "—")}</td>
          <td data-label="Notes">${escapeHTML(rsvp?.notes || "—")}</td>
          <td data-label="Last updated">${escapeHTML(submittedAt || "—")}</td>
        </tr>
      `;
    }).join("");
  }

  function renderMissingInfo() {
    const missingGuests = getGuests().map((guest) => ({
      ...guest,
      missingFields: getMissingFields(guest)
    })).filter((guest) => guest.missingFields.length > 0);

    if (missingGuests.length === 0) {
      missingInfoList.innerHTML = `<div class="notice">All guest contact records are complete.</div>`;
      return;
    }

    missingInfoList.innerHTML = missingGuests.map((guest) => `
      <article class="missing-info-item">
        <div>
          <h3>${escapeHTML(guest.household)}</h3>
          <p>${escapeHTML(guest.name)} · Invite code: <strong>${escapeHTML(guest.code)}</strong></p>
          <p class="missing-info-item__fields">Missing: ${guest.missingFields.map(escapeHTML).join(", ")}</p>
        </div>
        <div class="missing-info-item__actions">
          <label>Guest info link<input type="text" value="${escapeHTML(buildGuestInfoUrl(guest.code))}" readonly></label>
          <div class="button-row">
            <button class="button button--secondary" type="button" data-copy-missing-link="${escapeHTML(guest.code)}">Copy Link</button>
            <button class="button button--ghost" type="button" data-edit="${escapeHTML(guest.id)}">Edit</button>
          </div>
        </div>
      </article>
    `).join("");
  }

  function renderPhotoReview() {
    if (!photoReviewList) return;
    if (!galleryCache.length) {
      photoReviewList.innerHTML = `<div class="notice">No guest photos are waiting for review.</div>`;
      return;
    }

    photoReviewList.innerHTML = galleryCache.map((asset) => `
      <article class="photo-review-item" data-photo-id="${escapeHTML(asset.id)}">
        <img src="${escapeHTML(asset.image_url)}" alt="${escapeHTML(asset.alt_text || asset.title || "Guest upload")}">
        <div class="photo-review-item__body">
          <p class="kicker">${escapeHTML(asset.uploaded_by_name || "Guest upload")}</p>
          <label>Title<input class="photo-title" type="text" value="${escapeHTML(asset.title || "Guest upload")}"></label>
          <label>Alt text<input class="photo-alt" type="text" value="${escapeHTML(asset.alt_text || asset.title || "Guest uploaded wedding photo")}"></label>
          <label>Gallery section<select class="photo-section">
            <option value="guest_uploads"${asset.section === "guest_uploads" ? " selected" : ""}>Guest uploads</option>
            <option value="engagement"${asset.section === "engagement" ? " selected" : ""}>Engagement</option>
            <option value="wedding"${asset.section === "wedding" ? " selected" : ""}>Wedding</option>
          </select></label>
          <div class="button-row">
            <button class="button button--primary" type="button" data-approve-photo="${escapeHTML(asset.id)}">Approve</button>
            <button class="button button--ghost" type="button" data-delete-photo="${escapeHTML(asset.id)}">Delete</button>
          </div>
        </div>
      </article>
    `).join("");
  }

  function renderApprovedPhotos() {
    if (!approvedPhotoList) return;
    if (!approvedGalleryCache.length) {
      approvedPhotoList.innerHTML = `<div class="notice">No photos have been approved yet.</div>`;
      return;
    }

    approvedPhotoList.innerHTML = approvedGalleryCache.map((asset) => `
      <article class="photo-review-item" data-photo-id="${escapeHTML(asset.id)}">
        <img src="${escapeHTML(asset.image_url)}" alt="${escapeHTML(asset.alt_text || asset.title || "Approved gallery photo")}">
        <div class="photo-review-item__body">
          <p class="kicker">${escapeHTML(asset.section || "Gallery")}</p>
          <h3>${escapeHTML(asset.title || "Approved photo")}</h3>
          <p>${escapeHTML(asset.alt_text || "No alt text set.")}</p>
          <p><small>Uploaded by ${escapeHTML(asset.uploaded_by_name || "unknown guest")}</small></p>
          <div class="button-row">
            <button class="button button--primary" type="button" data-delete-approved-photo="${escapeHTML(asset.id)}">Delete From Gallery</button>
          </div>
        </div>
      </article>
    `).join("");
  }

  function fillForm(id) {
    const guest = getGuests().find((item) => item.id === id);
    if (!guest) return;
    $("#guest-form-title").textContent = "Edit guest";
    $("#guest-id").value = guest.id;
    $("#guest-household").value = guest.household;
    $("#guest-name").value = guest.name || "";
    $("#guest-code").value = guest.code;
    $("#guest-phone").value = guest.phone || "";
    $("#guest-email").value = guest.email || "";
    $("#guest-address").value = guest.address || "";
    $("#guest-plusones").value = guest.plusOnes || 0;
    $("#guest-tags").value = guest.tags || "";
    renderMemberEditor(getAdditionalMembers(guest));
    guestForm.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function deleteGuest(id) {
    await apiJson(`/api/admin/guests?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    await renderAll();
  }

  function guestFromForm() {
    const members = Array.from(memberEditorList.querySelectorAll(".member-row")).map((row) => ({
      id: row.querySelector(".member-id").value.trim(),
      name: row.querySelector(".member-name").value.trim(),
      type: row.querySelector(".member-type").value
    })).filter((member) => member.name);
    const primaryName = $("#guest-name").value.trim();
    return {
      id: $("#guest-id").value,
      householdName: $("#guest-household").value.trim(),
      primaryName,
      inviteCode: $("#guest-code").value.trim().toUpperCase(),
      phone: $("#guest-phone").value.trim(),
      email: $("#guest-email").value.trim(),
      address: $("#guest-address").value.trim(),
      allowedPlusOnes: Number($("#guest-plusones").value || 0),
      tags: $("#guest-tags").value.trim(),
      guests: members
    };
  }

  function csvDownload(filename, rows) {
    const csv = rows.map((row) => row.map((cell) => `"${String(cell ?? "").replaceAll('"', '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function renderAll() {
    dashboard.innerHTML = `<div class="notice">Loading dashboard...</div>`;
    missingInfoList.innerHTML = `<div class="notice">Loading missing information...</div>`;
    if (photoReviewList) photoReviewList.innerHTML = `<div class="notice">Loading photo review...</div>`;
    if (approvedPhotoList) approvedPhotoList.innerHTML = `<div class="notice">Loading approved photos...</div>`;
    const dataStatus = await loadData();
    if (dataStatus.guestsLoaded) {
      renderGuests();
      renderMissingInfo();
    } else {
      missingInfoList.innerHTML = `<div class="notice">Could not load missing information.</div>`;
    }

    if (dataStatus.guestsLoaded && dataStatus.rsvpsLoaded) {
      renderDashboard();
      renderRsvpTable();
    } else {
      const accessHint = dataStatus.errors.includes("Unauthorized")
        ? " Cloudflare Access did not authorize this request. Sign in at the protected site address, then reload this page."
        : "";
      dashboard.innerHTML = `<div class="notice">Could not load dashboard data: ${escapeHTML(dataStatus.errors.join(" "))}${escapeHTML(accessHint)}</div>`;
      rsvpTableBody.innerHTML = `<tr><td colspan="6">Could not load RSVP details: ${escapeHTML(dataStatus.errors.join(" "))}${escapeHTML(accessHint)}</td></tr>`;
    }

    if (photoReviewList && !photoReviewList.textContent.startsWith("Could not load")) renderPhotoReview();
    if (approvedPhotoList && !approvedPhotoList.textContent.startsWith("Could not load")) renderApprovedPhotos();
  }

  guestForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submitButton = guestForm.querySelector("button[type='submit']");
    submitButton.disabled = true;
    submitButton.textContent = "Saving...";
    try {
      await apiJson("/api/admin/guests", {
        method: "POST",
        body: JSON.stringify(guestFromForm())
      });
      blankForm();
      await renderAll();
    } catch (err) {
      alert(err.message || "Could not save guest.");
    } finally {
      submitButton.disabled = false;
      submitButton.textContent = "Save Guest";
    }
  });

  tableBody.addEventListener("click", async (event) => {
    const editId = event.target.dataset.edit;
    const deleteId = event.target.dataset.delete;
    if (editId) fillForm(editId);
    if (deleteId && window.confirm("Delete this household?")) {
      await deleteGuest(deleteId);
    }
  });

  guestSearch.addEventListener("input", renderGuests);
  rsvpSearch.addEventListener("input", renderRsvpTable);
  guestSearchForm.addEventListener("submit", (event) => {
    event.preventDefault();
    renderGuests();
  });

  missingInfoList.addEventListener("click", (event) => {
    const editId = event.target.dataset.edit;
    if (editId) fillForm(editId);
    const code = event.target.dataset.copyMissingLink;
    if (!code) return;
    const url = buildGuestInfoUrl(code);
    navigator.clipboard.writeText(url).then(() => {
      event.target.textContent = "Copied";
      setTimeout(() => { event.target.textContent = "Copy Link"; }, 1400);
    }).catch(() => {
      const input = event.target.closest(".missing-info-item").querySelector("input[readonly]");
      input.select();
      document.execCommand("copy");
    });
  });

  if (photoReviewList) {
    photoReviewList.addEventListener("error", (event) => {
      if (!event.target.matches(".photo-review-item img")) return;
      event.target.closest(".photo-review-item").insertAdjacentHTML(
        "beforeend",
        `<div class="notice">Preview image could not load. Open <a href="${escapeHTML(event.target.src)}" target="_blank" rel="noopener">the image URL</a> to inspect the response.</div>`
      );
    }, true);

    photoReviewList.addEventListener("click", async (event) => {
      const approveId = event.target.dataset.approvePhoto;
      const deleteId = event.target.dataset.deletePhoto;
      const id = approveId || deleteId;
      if (!id) return;

      const item = event.target.closest(".photo-review-item");
      if (approveId) {
        await apiJson("/api/admin/gallery", {
          method: "POST",
          body: JSON.stringify({
            id,
            action: "approve",
            title: item.querySelector(".photo-title").value.trim(),
            altText: item.querySelector(".photo-alt").value.trim(),
            section: item.querySelector(".photo-section").value
          })
        });
        await renderAll();
      }

      if (deleteId && window.confirm("Delete this uploaded photo?")) {
        await apiJson(`/api/admin/gallery?id=${encodeURIComponent(id)}`, { method: "DELETE" });
        await renderAll();
      }
    });
  }

  if (approvedPhotoList) {
    approvedPhotoList.addEventListener("error", (event) => {
      if (!event.target.matches(".photo-review-item img")) return;
      event.target.closest(".photo-review-item").insertAdjacentHTML(
        "beforeend",
        `<div class="notice">Preview image could not load. Open <a href="${escapeHTML(event.target.src)}" target="_blank" rel="noopener">the image URL</a> to inspect the response.</div>`
      );
    }, true);

    approvedPhotoList.addEventListener("click", async (event) => {
      const id = event.target.dataset.deleteApprovedPhoto;
      if (!id) return;
      if (!window.confirm("Delete this approved photo from the gallery and R2 storage?")) return;
      await apiJson(`/api/admin/gallery?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      await renderAll();
    });
  }

  $("#reset-guest-form").addEventListener("click", blankForm);
  $("#add-member").addEventListener("click", () => {
    const members = Array.from(memberEditorList.querySelectorAll(".member-row")).map((row) => ({
      id: row.querySelector(".member-id").value.trim(),
      name: row.querySelector(".member-name").value.trim(),
      type: row.querySelector(".member-type").value
    }));
    members.push({ id: "", name: "", type: "adult" });
    renderMemberEditor(members);
  });
  memberEditorList.addEventListener("click", (event) => {
    if (!event.target.classList.contains("member-remove")) return;
    const rows = Array.from(memberEditorList.querySelectorAll(".member-row"));
    if (rows.length === 1) {
      rows[0].querySelector(".member-id").value = "";
      rows[0].querySelector(".member-name").value = "";
      rows[0].querySelector(".member-type").value = "adult";
      return;
    }
    event.target.closest(".member-row").remove();
  });

  $("#generate-link").addEventListener("click", () => {
    const guest = getGuests().find((item) => item.id === linkSelect.value);
    if (!guest) return;
    $("#generated-link").value = buildGuestInfoUrl(guest.code);
    $("#generated-link-wrap").classList.remove("hidden");
  });

  $("#copy-link").addEventListener("click", async () => {
    const input = $("#generated-link");
    input.select();
    try {
      await navigator.clipboard.writeText(input.value);
      $("#copy-link").textContent = "Copied";
      setTimeout(() => { $("#copy-link").textContent = "Copy"; }, 1400);
    } catch {
      document.execCommand("copy");
    }
  });

  $("#export-guests").addEventListener("click", () => {
    const rows = [["Household", "Primary Name", "Members", "Adult Count", "Child Count", "Missing Fields", "Phone", "Email", "Address", "Plus Ones", "Tags", "Code"]];
    getGuests().forEach((guest) => {
      const members = getMembers(guest);
      rows.push([
        guest.household,
        guest.name,
        members.map((member) => `${member.name} (${member.type})`).join("; "),
        members.filter((member) => member.type !== "child").length,
        members.filter((member) => member.type === "child").length,
        getMissingFields(guest).join("; "),
        guest.phone,
        guest.email,
        guest.address,
        guest.plusOnes,
        guest.tags,
        guest.code
      ]);
    });
    csvDownload("wedding-guests.csv", rows);
  });

  $("#export-rsvps").addEventListener("click", () => {
    const rows = [["Household", "Code", "Status", "Count", "Attending Members", "Plus One Attending", "Plus One Name", "Song", "Notes", "Submitted At"]];
    getRsvps().forEach((rsvp) => rows.push([
      rsvp.household,
      rsvp.code,
      rsvp.status,
      rsvp.count,
      (rsvp.attendingMembers || []).map((member) => `${member.name} (${member.type})`).join("; "),
      rsvp.plusOne && rsvp.plusOne.attending ? "Yes" : "No",
      rsvp.plusOne && rsvp.plusOne.attending ? rsvp.plusOne.name : "",
      rsvp.song,
      rsvp.notes,
      rsvp.submittedAt
    ]));
    csvDownload("wedding-rsvps.csv", rows);
  });

  blankForm();
  renderAll().catch((err) => {
    if (photoReviewList) {
      photoReviewList.innerHTML = `<div class="notice">Admin data could not load: ${escapeHTML(err.message || "Unknown error")}</div>`;
    }
  });

  window.addEventListener("focus", () => {
    renderAll().catch(() => {});
  });
})();
