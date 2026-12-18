import Foundation
import FoundationModels

@available(macOS 26.0, *)
func proposalSchema() throws -> GenerationSchema {
    typealias Schema = DynamicGenerationSchema
    let plan = Schema(name: "Plan", anyOf: ["shared", "priority", "split1", "split2", "split3",
        "hold1", "hold2", "hold50", "hold200", "hold300", "hold400", "hold500"])
    let latency = Schema(type: Int.self, guides: [.range(0...10000)])
    let fields: [Schema.Property] = [
        .init(name: "plan", schema: plan),
        .init(name: "paymentMs", description: "결제 최장 소요 시간(ms)", schema: latency),
        .init(name: "batchMs", description: "정산 최장 소요 시간(ms)", schema: latency),
        .init(name: "reason", description: "운영안을 고른 이유. 짧은 한국어 한 문장.", schema: Schema(type: String.self)),
        .init(name: "assumption", description: "이 운영안이 성립하는 조건. 짧은 한국어 한 문장.", schema: Schema(type: String.self)),
        .init(name: "question", description: "다음 실험에 관한 짧은 한국어 질문 한 문장.", schema: Schema(type: String.self)),
    ]
    return try GenerationSchema(root: Schema(name: "Proposal", properties: fields), dependencies: [])
}

@main
struct OrbitInference {
    static func main() async {
        guard #available(macOS 26.0, *), SystemLanguageModel.default.isAvailable else {
            FileHandle.standardError.write(Data("unavailable".utf8))
            exit(2)
        }
        if CommandLine.arguments.dropFirst().first == "--status" {
            print("available")
            return
        }
        let data = FileHandle.standardInput.readDataToEndOfFile()
        guard data.count <= 4096, let prompt = String(data: data, encoding: .utf8), !prompt.isEmpty else { exit(3) }
        do {
            let session = LanguageModelSession(instructions: "Orbit의 합성 DB 실험을 검토하세요. reason, assumption, question은 한국어로 쓰고 결제와 정산을 구분하세요. JSON 출력 구조를 따르세요. 도구는 없습니다.")
            let response = try await session.respond(to: prompt, schema: proposalSchema(),
                options: GenerationOptions(samplingMode: .greedy, maximumResponseTokens: 720))
            FileHandle.standardOutput.write(Data(response.content.jsonString.utf8))
        } catch {
            FileHandle.standardError.write(Data(String(describing: error).prefix(500).utf8))
            exit(4)
        }
    }
}

