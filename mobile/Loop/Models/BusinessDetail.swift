/// Everything about one business: the summary fields plus the extras from `BusinessDetail` in docs/api.md.
struct BusinessDetail: Codable, Sendable, Hashable, Identifiable {
    var summary: BusinessSummary
    let description: String
    let phone: String?
    let website: String?
    /// Always seven entries, Sunday first.
    let hours: [DayHours]
    let offers: [Offer]
    let terms: String

    var id: String { summary.id }

    private enum CodingKeys: String, CodingKey {
        case description
        case phone
        case website
        case hours
        case offers
        case terms
    }

    init(
        summary: BusinessSummary,
        description: String,
        phone: String?,
        website: String?,
        hours: [DayHours],
        offers: [Offer],
        terms: String
    ) {
        self.summary = summary
        self.description = description
        self.phone = phone
        self.website = website
        self.hours = hours
        self.offers = offers
        self.terms = terms
    }

    /// The API sends the summary fields and the detail fields in one flat object.
    init(from decoder: any Decoder) throws {
        summary = try BusinessSummary(from: decoder)
        let container = try decoder.container(keyedBy: CodingKeys.self)
        description = try container.decode(String.self, forKey: .description)
        phone = try container.decodeIfPresent(String.self, forKey: .phone)
        website = try container.decodeIfPresent(String.self, forKey: .website)
        hours = try container.decode([DayHours].self, forKey: .hours)
        offers = try container.decode([Offer].self, forKey: .offers)
        terms = try container.decode(String.self, forKey: .terms)
    }

    func encode(to encoder: any Encoder) throws {
        try summary.encode(to: encoder)
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(description, forKey: .description)
        try container.encode(phone, forKey: .phone)
        try container.encode(website, forKey: .website)
        try container.encode(hours, forKey: .hours)
        try container.encode(offers, forKey: .offers)
        try container.encode(terms, forKey: .terms)
    }
}
