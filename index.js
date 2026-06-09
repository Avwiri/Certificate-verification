const {onRequest} = require("firebase-functions/v2/https");
const admin = require("firebase-admin");
const cors = require("cors")({origin: true});

admin.initializeApp();
const db = admin.firestore();

exports.uploadCertificates = onRequest({cors: true}, async (req, res) => {
  if (req.method === "OPTIONS") {
    res.set("Access-Control-Allow-Origin", "*");
    res.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.set("Access-Control-Allow-Headers", "Content-Type");
    res.status(204).send("");
    return;
  }

  cors(req, res, async () => {
    try {
      if (req.method !== "POST") {
        res.status(405).json({error: "Method not allowed"});
        return;
      }

      const {csvText} = req.body;
      if (!csvText) {
        res.status(400).json({error: "No CSV data provided"});
        return;
      }

      const lines = csvText.trim().split("\n");
      const certificates = [];

      for (let i = 1; i < lines.length; i++) {
        const values = lines[i].split(",").map(v => v.trim());
        if (values.length < 4) continue;

        const cert = {
          recipient_name: values[0],
          training_module: values[1],
          issue_date: values[2],
          certificate_id: values[3],
          qr_code_url: values[4] || "",
          verified: false,
          verification_count: 0,
          created_at: admin.firestore.FieldValue.serverTimestamp()
        };

        await db.collection("certificates").doc(cert.certificate_id).set(cert);
        certificates.push(cert);
      }

      res.status(200).json({
        success: true,
        count: certificates.length,
        message: `Successfully uploaded ${certificates.length} certificates`
      });
    } catch (error) {
      console.error("Upload error:", error);
      res.status(500).json({error: error.message});
    }
  });
});

exports.verifyCertificate = onRequest({cors: true}, async (req, res) => {
  if (req.method === "OPTIONS") {
    res.set("Access-Control-Allow-Origin", "*");
    res.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.set("Access-Control-Allow-Headers", "Content-Type");
    res.status(204).send("");
    return;
  }

  try {
    const certId = req.query.certId;
    if (!certId) {
      res.status(400).json({error: "No certificate ID provided"});
      return;
    }

    const docRef = db.collection("certificates").doc(certId);
    const doc = await docRef.get();

    if (!doc.exists) {
      res.status(404).json({error: "Certificate not found"});
      return;
    }

    await docRef.update({
      verified: true,
      verification_count: admin.firestore.FieldValue.increment(1),
      last_verified: admin.firestore.FieldValue.serverTimestamp()
    });

    const updatedDoc = await docRef.get();
    res.status(200).json({
      success: true,
      certificate: updatedDoc.data()
    });
  } catch (error) {
    console.error("Verify error:", error);
    res.status(500).json({error: error.message});
  }
});

exports.getAllCertificates = onRequest({cors: true}, async (req, res) => {
  if (req.method === "OPTIONS") {
    res.set("Access-Control-Allow-Origin", "*");
    res.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.set("Access-Control-Allow-Headers", "Content-Type");
    res.status(204).send("");
    return;
  }

  try {
    const snapshot = await db.collection("certificates").get();
    const certificates = [];
    snapshot.forEach(doc => {
      certificates.push({id: doc.id, ...doc.data()});
    });

    res.status(200).json({
      success: true,
      count: certificates.length,
      certificates: certificates
    });
  } catch (error) {
    console.error("Get all error:", error);
    res.status(500).json({error: error.message});
  }
});

exports.certificateStats = onRequest({cors: true}, async (req, res) => {
  if (req.method === "OPTIONS") {
    res.set("Access-Control-Allow-Origin", "*");
    res.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.set("Access-Control-Allow-Headers", "Content-Type");
    res.status(204).send("");
    return;
  }

  try {
    const snapshot = await db.collection("certificates").get();
    let total = 0;
    let verified = 0;
    let totalVerifications = 0;

    snapshot.forEach(doc => {
      const data = doc.data();
      total++;
      if (data.verified) verified++;
      totalVerifications += data.verification_count || 0;
    });

    res.status(200).json({
      success: true,
      stats: {
        total_certificates: total,
        verified_certificates: verified,
        unverified_certificates: total - verified,
        total_verifications: totalVerifications,
        average_verifications_per_cert: total > 0 ? (totalVerifications / total).toFixed(2) : "0"
      }
    });
  } catch (error) {
    console.error("Stats error:", error);
    res.status(500).json({error: error.message});
  }
});
