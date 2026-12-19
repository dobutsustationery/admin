# Repair photos and inspect history

[Admin design](README.md) · Proposed for review · Tools → Repair Imported Photos and Photo History · `/photo-repair`, `/photo-history`

One row represents a stocked listing. Its thumbnail strip selects a single photo for side-by-side review. Both images have dimensions and a full-size preview. The action names the fate of this candidate.

![Repair photos and inspect history — One row represents a stocked listing](images/repair.png)

## What I need to do

- I can check stocked listings for missing or suspect photos. I see why each photo needs attention. A photo unused by any listing stays out of the repair queue. Already resolved photos remain in Completed. Counts distinguish listings from photos.
- I can start with the filename, capture date if known and a preview, then choose the original in Google Photos. A past selection that has expired gives me **Choose original**. Canceling leaves the current photo untouched.
- After processing I can compare at the same zoom, choose another original, process again or approve the new candidate. Each replacement requires my review. Identical dimensions alone do not prove that an image is good.
- I can reload, search by filename and resume my selected photo under Review after it leaves Needs original. In History I can inspect previous versions, see which products use the photo and start a replacement even outside the repair queue.
- I can see what changed locally and which stores still need a photo update.

## Screen review

Review three photos on one listing. Approve one, redo one and leave the other untouched. Verify the correct listing and variant references still resolve after reload. Include a missing thumbnail with a useful fallback, an expired source and a clean scan with no outstanding work.

[Photos](photos.md) · [Product editor](product.md) · [Compare store images](shopify.md)
