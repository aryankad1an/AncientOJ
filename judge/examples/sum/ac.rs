fn main() {
    let mut input = String::new();
    std::io::stdin().read_line(&mut input).unwrap();
    let sum: i64 = input.split_whitespace().map(|s| s.parse::<i64>().unwrap()).sum();
    println!("{sum}");
}
