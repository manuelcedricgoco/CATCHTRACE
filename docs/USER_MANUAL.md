# User manual

CATCHTRACE follows fish from the catch to the buyer. You register a catch once, put its QR label on the container, and record what happens to it.
You can do this **without a connection**. The app sends your work when the connection returns.

The pictures show practice records, not real ones.

- [Sign in](#sign-in)
- [Is my work saved?](#is-my-work-saved)
- [Register a catch](#register-a-catch)
- [Label and scan](#label-and-scan)
- [Move fish](#move-fish)
- [Record a temperature](#record-a-temperature)
- [Record handling](#record-handling)
- [Inspect fish](#inspect-fish)
- [Deliver fish](#deliver-fish)
- [Understand risk](#understand-risk)
- [Map](#map)
- [Reports](#reports)
- [For Administrators](#for-administrators)
- [Questions](#questions)

## Who can do what

| | Administrator | Operator | Field Inspector |
|---|---|---|---|
| See batches, map, temperatures, inspections, risk | Yes | Yes | Yes |
| Register batches, movements and deliveries | Yes | Yes | |
| Add operators and vessels | Yes | Yes | |
| Record temperatures and handling | Yes | Yes | Yes |
| Record inspections | Yes | | Yes |
| Reports | Yes | Yes | |
| Species, references, storage facilities | Yes | | |
| Accounts, settings, audit log, deleting records | Yes | | |

There can be three accounts at most.

## Sign in

Enter the email address and password your Administrator gave you. You need a connection for this. After that you can work offline.

On a phone, tap **Server address** first if your Administrator gave you one.

To change your password, open **My account** and choose **Change password**. This needs a connection and signs out your other devices.

<img src="images/phone-dashboard.png" alt="Dashboard on a phone" width="260">

On a phone, the buttons are at the bottom. Everything else is under **More**. On a computer, the menu is on the left.

## Is my work saved?

Look at the top right corner.

| You see | What it means | What to do |
|---|---|---|
| **Synchronized** | Everything is on the server | Nothing |
| **Waiting to sync**, with a number | Saved on this device, not sent yet | Nothing. It is sent when there is a connection |
| **Offline** | There is no connection | Keep working |
| **Server not reached** | The server does not answer | Keep working. Tell the Administrator if it stays |
| **Not accepted** | The server refused an entry | Tap it, read the reason, then **Try again** or **Discard** |
| **Conflict** | Two people changed the same record | Tap it, then **Compare**, and choose which version to keep |
| **Sign in to sync** | Your session ended | Sign in again. Your entries are kept |

On a phone you see only the symbol and a number. Tap it for details.

**Before you clear the browser data, uninstall the app or give the device to someone else**, wait until it says Synchronized. Entries that were not
sent exist only on that device.

![Synchronization page](images/synchronization.png)

## Register a catch

1. Choose **Register batch** on the dashboard.
2. Choose the species. Type a few letters to search. Local names such as *tulingan* work.
3. Choose the operator, fishing area and landing site. The vessel is optional. If one is missing, add it from the same list.
4. Enter the weight and when it was caught.
5. Choose **Register batch**.

![Registering a batch](images/register-batch.png)

The batch gets its code, such as `MBO-261227-7K3QF`, and its QR label at once, even offline.

If the app says **This may already be registered**, compare it with the batch it names. Choose **Register anyway** only if it is a different catch.

Register one batch for each species and catch. Once the batch has moved, its weight, time and places cannot be changed.

## Label and scan

Open the batch. Under **QR label**, choose **Print label** or **Download**. The label shows the code, species, weight,
time of catch and landing site, never a person's name. Protect it from water, for example with clear tape.

To open a batch, choose **Scan QR code** and point the camera at the label. If the camera does not work, choose **Read from a picture** or type the code
that is printed below the QR code.

![Batch page](images/batch.png)

The batch page shows where the fish is now, its whole journey, its temperatures and its risk.

## Move fish

1. Open the batch and choose **Movement**.
2. Choose what happened:
   - **Landing:** from the fishing area to a landing site.
   - **Into storage:** from a landing site or fishing area into a storage facility.
   - **Transfer:** from one storage facility to another.
3. Choose where it goes, the weight and the time.
4. Choose **Record movement**.

To move only a part, enter the smaller weight. The rest stays where it is.

![Recording a movement](images/movement.png)

If a storage facility would hold more than its capacity, only an Administrator can allow it, and has to give a reason.

Movements cannot be edited. If you made a mistake, record what really happened next, or ask your Administrator.

## Record a temperature

1. Open the batch and choose **Temperature**. For a cold room, choose **Record temperature** on the **Facilities** page.
2. Enter what the thermometer showed. **Never enter a guess.**
3. Choose where you measured: **Inside the fish**, **Storage air** or **Vehicle air**.
4. Choose **Record**.

![Recording a temperature](images/temperature.png)

The app compares your measurement with the reference that the Administrator set, and shows **Within reference**, **Warning** or **Critical**.
After a warning, check the ice or the cold room, and measure again.

Measure at least every six hours. A longer gap counts as missing data and raises the risk.

## Record handling

Open the batch and choose **Handling**. Choose what was done, such as icing, washing or packing, and whether it was satisfactory. If something
**needs attention**, describe it. You can add photos.

## Inspect fish

For Field Inspectors and Administrators.

1. Open the batch and choose **Inspection**.
2. Choose the overall result: good, acceptable, poor or rejected. Explain a poor or rejected result.
3. Add what you saw: odor, eyes, gills and texture.
4. Take photos, and choose **Add my location** if it helps.

Photos stay on the device until there is a connection. An inspection cannot be edited afterwards.

## Deliver fish

1. On the **Deliveries** page, choose **New delivery**.
2. Enter the recipient, the destination and when it leaves.
3. Choose the batches and weights. This reserves the fish, but it stays in storage.
4. Choose **Schedule delivery**.
5. When the vehicle leaves, open the delivery and choose **Dispatch**.
6. When it arrives, choose **Confirm delivery**. Enter who received it and how much they accepted.

If the buyer accepts less than you sent, enter the accepted weight. The rest goes back to where it came from.

If the buyer refuses everything, choose **Return all**. A delivery that has not left can be stopped with **Cancel delivery**.

## Understand risk

Each batch is **low**, **moderate** or **high** risk. This tells you what to check first. The batch page lists the reasons, such as the time since the
catch, warm readings, or missing temperatures.

![Risk page](images/risk.png)

- Check high-risk batches first: measure the temperature, add ice, and ask for an inspection.
- Risk rises with time, so it can change when nobody recorded anything.
- New batches are assessed after they reach the server.

**Risk is not a food safety certificate.** Low risk does not prove that fish is safe to eat. The decision belongs to a person who has inspected it.

## Map

The map shows fishing areas, landing sites, storage and destinations, with the fish at each place. Use the search and filters above it.

![Map](images/map.png)

Without a connection, the background may be empty in areas you have not opened before. The markers and the list still work.

## Reports

For Administrators and Operators. This needs a connection, because reports include the work of every device.

1. Open **Reports** and choose one.
2. Choose the period. You can also search and filter.
3. Choose **Print**, **PDF** or **Excel**.

## For Administrators

### First start

The first screen of a new system offers **Set up**. Create your account, then add in this order:

1. **Settings:** the name of your organization, shown on reports.
2. **Facilities:** fishing areas, landing sites and destinations under **Add location**, and storage under **Add facility**.
3. **Operators** and **Vessels**.
4. **Species:** check the list and the temperature references. Each reference names its source. Have them confirmed by a fisheries expert.
5. **Accounts:** the other two people.

### Accounts

There are three places, including yours. **Deactivate** stops a person from signing in and keeps everything they recorded, but the place stays taken.
To give the place to someone new, edit the account: change its name, email address, role and password. Earlier records will then
show the new name, so note the date of the change.

If someone forgot their password, edit their account and enter a new one. The app sends no emails.

### Removing records

**Delete** works only for records nothing else depends on. For the rest, edit the record and turn off **Active**. It keeps its history but
can no longer be chosen.

### Verify inspections

On the **Inspections** page, open an inspection and choose **Verify** if you trust the result. Verified inspections of real fish are what a
prediction model can later learn from. Do not verify practice entries.

### Audit log

It shows who signed in and who changed what, with the old and new values. Nobody can edit it.

## Questions

**Can two people work at the same time?** Yes, each on their own device. If both change the same record, the app asks which version to keep.

**Can I open the web app in two tabs?** No. Close the other tab.

**The app says there is not enough fish.** Someone may have moved or reserved it. Synchronize, then look at **Where the fish is** on the batch page.

**The time is refused.** Times cannot be in the future, or before the fish arrived at that place. Check the clock of your device.

**I registered a batch twice.** Ask your Administrator to delete the wrong one before it moves.

**The phone was lost.** Tell your Administrator to change your password at once. That signs out the phone. Entries that were not sent are lost.
