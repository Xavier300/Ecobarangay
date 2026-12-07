import { collectionPolicyDetails, collectionPolicyTitle } from "../shared/collectionPolicy";

export const notices = {
  terms: {
    title: "Terms of Use",
    intro:
      "These terms describe responsible use of EcoBarangay for waste collection monitoring and illegal-dumping reporting within Barangay Calatagan Proper.",
    sections: [
      [
        "Accounts and service area",
        "Residents must provide accurate registration and household details, keep sign-in credentials private, and use their own account. Official and collector access is assigned by an administrator. Tell the barangay office if you believe your account has been used without permission. Features and schedules apply only to the supported barangay service area.",
      ],
      [
        "Reports and evidence",
        "Submit illegal-dumping reports only for appropriate public areas. Provide truthful descriptions and location details. Do not enter private property to gather evidence, upload unrelated private activities, or include unnecessary personal information or images of uninvolved people. Authorized barangay personnel may review submitted material to assess and respond to a report.",
      ],
      [
        "Prohibited use",
        "Do not submit knowingly false, misleading, abusive, offensive, or unlawful content; impersonate another person; interfere with the service; attempt unauthorized access; or publish another person's report evidence without authorization.",
      ],
      [
        "Self-Compliance and collection",
        "A household may submit a pre-collection declaration for an upcoming scheduled collection. Submission does not guarantee pickup or approval. Barangay officials review declarations and may record the waste measured after collection. Check the collection schedule and your submission status in the app.",
      ],
      [collectionPolicyTitle, collectionPolicyDetails],
      [
        "Account restrictions",
        "Administrators may restrict or disable accounts used in violation of these terms or needed to protect users and the service. Contact the barangay office to ask about a restriction.",
      ],
      [
        "Availability and changes",
        "Schedules, status updates, CCTV availability, and notifications depend on operational and network conditions. The barangay may update service features or these terms. Material changes should be presented to users before continued use where required.",
      ],
    ],
    footer: "For questions about these terms, contact the Barangay Calatagan Proper office.",
  },
  privacy: {
    title: "Privacy Policy",
    intro:
      "This notice explains how EcoBarangay uses information for waste collection and illegal-dumping reports in Barangay Calatagan Proper.",
    sections: [
      [
        "Information used",
        "Account data may include your name, email, phone number, and zone. Collection and Self-Compliance records may include household address, collection date, declared waste, review status, and measured waste. Illegal-dumping reports may include descriptions, photos or videos, location, date, and status. The service also keeps basic security and activity records needed to operate accounts.",
      ],
      [
        "Why it is used",
        "Information supports account access, collection schedules, household waste records, report review, responses to illegal dumping, notifications, and service security. Please avoid submitting information about people unrelated to an incident.",
      ],
      [
        "Who can access it",
        "Access within the app is limited by role. Residents can see their own records; authorized barangay officials can review reports and household submissions; collectors can see information relevant to assigned collections. Technical service providers may process data to host or operate the system under the barangay's arrangements.",
      ],
      [
        "Storage, retention, and rights",
        "The barangay should keep records only as long as needed for these purposes and its approved retention schedule, then remove or archive them according to that schedule. Contact the Barangay Calatagan Proper office for the applicable retention period or to request access, correction, or other action concerning your information. The Philippine Data Privacy Act of 2012 and related rules apply.",
      ],
      [
        "Changes to this notice",
        "Changes to data practices should be reflected in this notice and communicated to users when required.",
      ],
    ],
    footer: "Contact the Barangay Calatagan Proper office for questions about your information.",
  },
  cctv: {
    title: "CCTV & Data Notice",
    intro:
      "EcoBarangay may display or use CCTV information from designated public monitoring areas for authorized waste-management and illegal-dumping monitoring purposes. Accepting the Terms of Use acknowledges this notice; it does not authorize or control CCTV operation.",
    sections: [
      [
        "Where and why",
        "Cameras used with the system should be limited to designated public monitoring areas and configured for the stated waste-management purpose. Cameras should avoid unnecessary views of homes, private spaces, or unrelated activities. Locations operating CCTV should provide visible notices describing the monitoring.",
      ],
      [
        "Access and safeguards",
        "Only authorized personnel should access camera feeds or recordings for review, incident validation, and related barangay operations. Access controls, security safeguards, and an approved retention schedule should apply. Footage should not be posted publicly through the resident app.",
      ],
      [
        "Reports containing footage",
        "If you submit a photo or video as report evidence, send only material relevant to the suspected incident in a public area. Avoid unnecessary personal information and images of people not involved. Authorized barangay personnel may review submitted footage and location details.",
      ],
    ],
    footer:
      "For questions about a specific camera, its recording period, or your data rights, contact the Barangay Calatagan Proper office.",
  },
} as const;

export type NoticeKey = keyof typeof notices;
